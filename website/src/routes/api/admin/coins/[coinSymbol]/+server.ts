import { error, isHttpError, json } from '@sveltejs/kit';
import { eq, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { coin, priceHistory } from '$lib/server/db/schema';
import { requireAdmin } from '$lib/server/admin';
import { MAX_FILE_SIZE } from '$lib/data/constants';
import { calculate24hMetrics } from '$lib/server/amm';
import { deleteObject, uploadCoinIcon } from '$lib/server/s3';
import { redis } from '$lib/server/redis';
import type { RequestHandler } from './$types';

const PRICE_PATTERN = /^\d{1,22}(?:\.\d{1,8})?$/;
const ALLOWED_ICON_TYPES = new Set([
	'image/jpeg',
	'image/jpg',
	'image/png',
	'image/gif',
	'image/webp'
]);

function readBoolean(formData: FormData, key: string): boolean {
	const value = formData.get(key);
	if (value === 'true') return true;
	if (value === 'false') return false;
	throw error(400, `Invalid ${key} value`);
}

export const PATCH: RequestHandler = async ({ params, request }) => {
	await requireAdmin(request);

	const symbol = params.coinSymbol?.toUpperCase();
	if (!symbol || !/^[A-Z0-9]{2,10}$/.test(symbol)) throw error(400, 'Invalid coin symbol');

	let formData: FormData;
	try {
		formData = await request.formData();
	} catch {
		throw error(400, 'Invalid form data');
	}

	const nameValue = formData.get('name');
	const name = typeof nameValue === 'string' ? nameValue.trim() : '';
	if (!name || name.length < 2 || name.length > 255 || !/^[a-zA-Z0-9]+$/.test(name)) {
		throw error(400, 'Coin name must be 2-255 letters or numbers');
	}

	const isListed = readBoolean(formData, 'isListed');
	const lockAction = formData.get('lockAction');
	if (lockAction !== 'unchanged' && lockAction !== 'lock' && lockAction !== 'unlock') {
		throw error(400, 'Invalid trading lock action');
	}

	const removeIcon = readBoolean(formData, 'removeIcon');
	const iconValue = formData.get('icon');
	const iconFile = iconValue instanceof File && iconValue.size > 0 ? iconValue : null;
	if (iconFile && removeIcon)
		throw error(400, 'Choose an icon or remove the current icon, not both');
	if (iconFile && iconFile.size > MAX_FILE_SIZE)
		throw error(400, 'Icon file must be smaller than 1MB');
	if (iconFile && !ALLOWED_ICON_TYPES.has(iconFile.type.toLowerCase())) {
		throw error(400, 'Icon must be a JPEG, PNG, GIF, or WebP image');
	}
	if (typeof iconValue === 'string' && iconValue.trim()) {
		throw error(400, 'Icon must be uploaded as a file');
	}
	if (iconValue && typeof iconValue !== 'string' && !(iconValue instanceof File)) {
		throw error(400, 'Invalid icon file');
	}

	const priceValue = formData.get('price');
	let price: string | null = null;
	if (typeof priceValue !== 'string') throw error(400, 'Invalid price');
	if (priceValue.trim()) {
		price = priceValue.trim();
		if (!PRICE_PATTERN.test(price) || !Number.isFinite(Number(price)) || Number(price) <= 0) {
			throw error(400, 'Price must be positive and have at most 8 decimal places');
		}
	}

	let uploadedIconKey: string | null = null;
	let result: {
		previousIcon: string | null;
		coin: {
			currentPrice: string;
			marketCap: string;
			change24h: string | null;
			volume24h: string | null;
			poolCoinAmount: string;
			poolBaseCurrencyAmount: string;
		};
		priceUpdate: {
			currentPrice: number;
			marketCap: number;
			change24h: number;
			volume24h: number;
			poolCoinAmount: number;
			poolBaseCurrencyAmount: number;
		} | null;
	};

	try {
		if (iconFile) {
			uploadedIconKey = await uploadCoinIcon(
				symbol,
				new Uint8Array(await iconFile.arrayBuffer()),
				iconFile.type
			);
		}

		result = await db.transaction(async (tx) => {
			const [currentCoin] = await tx
				.select({
					id: coin.id,
					icon: coin.icon,
					poolCoinAmount: coin.poolCoinAmount,
					poolBaseCurrencyAmount: coin.poolBaseCurrencyAmount,
					circulatingSupply: coin.circulatingSupply
				})
				.from(coin)
				.where(eq(coin.symbol, symbol))
				.for('update')
				.limit(1);

			if (!currentCoin) throw error(404, 'Coin not found');

			let priceMetrics: Awaited<ReturnType<typeof calculate24hMetrics>> | null = null;
			let priceUpdate: {
				currentPrice: number;
				marketCap: number;
				change24h: number;
				volume24h: number;
				poolCoinAmount: number;
				poolBaseCurrencyAmount: number;
			} | null = null;

			if (price !== null) {
				if (
					Number(currentCoin.poolCoinAmount) <= 0 ||
					Number(currentCoin.poolBaseCurrencyAmount) <= 0
				) {
					throw error(400, 'Cannot set a price while the liquidity pool is empty');
				}
				if (
					!Number.isFinite(Number(currentCoin.poolCoinAmount) * Number(price)) ||
					Number(currentCoin.poolCoinAmount) * Number(price) >= 1e22
				) {
					throw error(400, 'Price is too high for the current liquidity pool');
				}

				await tx.insert(priceHistory).values({ coinId: currentCoin.id, price });
				priceMetrics = await calculate24hMetrics(currentCoin.id, Number(price), tx);

				priceUpdate = {
					currentPrice: Number(price),
					marketCap: Math.min(Number(currentCoin.circulatingSupply) * Number(price), 1e38),
					change24h: priceMetrics.change24h,
					volume24h: Math.min(priceMetrics.volume24h, 1e38),
					poolCoinAmount: Number(currentCoin.poolCoinAmount),
					poolBaseCurrencyAmount: Number(currentCoin.poolCoinAmount) * Number(price)
				};
			}

			const iconUpdate = uploadedIconKey
				? { icon: uploadedIconKey }
				: removeIcon
					? { icon: null }
					: {};
			const lockUpdate =
				lockAction === 'lock'
					? { isLocked: true, tradingUnlocksAt: null }
					: lockAction === 'unlock'
						? { isLocked: false, tradingUnlocksAt: null }
						: {};
			const priceUpdateValues =
				price !== null && priceMetrics
					? {
							currentPrice: price,
							marketCap: sql`LEAST(${coin.circulatingSupply} * CAST(${price} AS NUMERIC), 1e38::NUMERIC)`,
							poolBaseCurrencyAmount: sql`${coin.poolCoinAmount} * CAST(${price} AS NUMERIC)`,
							change24h: priceMetrics.change24h.toString(),
							volume24h: Math.min(priceMetrics.volume24h, 1e38).toString()
						}
					: {};

			const [updatedCoin] = await tx
				.update(coin)
				.set({
					name,
					isListed,
					...iconUpdate,
					...lockUpdate,
					...priceUpdateValues,
					updatedAt: new Date()
				})
				.where(eq(coin.id, currentCoin.id))
				.returning({
					currentPrice: coin.currentPrice,
					marketCap: coin.marketCap,
					change24h: coin.change24h,
					volume24h: coin.volume24h,
					poolCoinAmount: coin.poolCoinAmount,
					poolBaseCurrencyAmount: coin.poolBaseCurrencyAmount
				});

			if (priceUpdate) {
				priceUpdate = {
					...priceUpdate,
					currentPrice: Number(updatedCoin.currentPrice),
					marketCap: Number(updatedCoin.marketCap),
					change24h: Number(updatedCoin.change24h ?? 0),
					volume24h: Number(updatedCoin.volume24h ?? 0),
					poolCoinAmount: Number(updatedCoin.poolCoinAmount),
					poolBaseCurrencyAmount: Number(updatedCoin.poolBaseCurrencyAmount)
				};
			}

			return {
				previousIcon: currentCoin.icon,
				coin: updatedCoin,
				priceUpdate
			};
		});
	} catch (e) {
		if (uploadedIconKey) {
			await deleteObject(uploadedIconKey).catch((cleanupError) => {
				console.error('Failed to clean up uploaded admin coin icon:', cleanupError);
			});
		}
		if (isHttpError(e)) throw e;
		console.error('Failed to update coin:', e);
		throw error(500, 'Failed to update coin');
	}

	const iconChanged = Boolean(uploadedIconKey) || removeIcon;
	if (iconChanged && result.previousIcon) {
		await deleteObject(result.previousIcon).catch((cleanupError) => {
			console.error('Failed to delete replaced coin icon:', cleanupError);
		});
	}

	if (result.priceUpdate) {
		void redis
			.publish(`prices:${symbol}`, JSON.stringify(result.priceUpdate))
			.catch((publishError) =>
				console.error('Failed to publish admin price update:', publishError)
			);
	}

	return json({ success: true, coin: result.coin });
};
