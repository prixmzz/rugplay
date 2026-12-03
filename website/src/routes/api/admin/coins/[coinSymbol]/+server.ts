import { error, isHttpError, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { coin, priceHistory, user } from '$lib/server/db/schema';
import { requireAdmin } from '$lib/server/admin';
import { FIXED_SUPPLY, MAX_FILE_SIZE } from '$lib/data/constants';
import { calculate24hMetrics } from '$lib/server/amm';
import { deleteObject, uploadCoinIcon } from '$lib/server/s3';
import { redis } from '$lib/server/redis';
import { closeCoin } from '$lib/server/close-coin';
import { parseTradeAmount } from '$lib/utils/swap';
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

interface AdminCoinFields {
	symbol: string;
	creatorId: number | null;
	marketCap: string;
	volume24h: string;
	change24h: string;
	poolCoinAmount: string;
	poolBaseCurrencyAmount: string;
	icon: string | null;
	isLocked: boolean;
	tradingUnlocksAt: Date | null;
}

function parseCoinFields(formData: FormData): AdminCoinFields | null {
	const value = formData.get('coinFields');
	if (value === null) return null;
	if (typeof value !== 'string') throw error(400, 'Invalid coin fields');

	let fields: Record<string, unknown>;
	try {
		const parsed: unknown = JSON.parse(value);
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			throw new Error('Expected object');
		}
		fields = parsed as Record<string, unknown>;
	} catch {
		throw error(400, 'Invalid coin fields');
	}

	const allowed = new Set([
		'symbol',
		'creatorId',
		'initialSupply',
		'circulatingSupply',
		'marketCap',
		'volume24h',
		'change24h',
		'poolCoinAmount',
		'poolBaseCurrencyAmount',
		'icon',
		'isLocked',
		'tradingUnlocksAt'
	]);
	if (Object.keys(fields).some((field) => !allowed.has(field))) {
		throw error(400, 'Coin fields contain an unsupported property');
	}

	const readString = (key: string, pattern: RegExp, allowNegative = false): string => {
		const field = fields[key];
		const regex = allowNegative ? new RegExp(`^-?${pattern.source.slice(1)}`) : pattern;
		if (typeof field !== 'string' || !regex.test(field) || !Number.isFinite(Number(field))) {
			throw error(400, `Invalid ${key}`);
		}
		return field;
	};
	const readDecimal = (key: string, scale: number, allowNegative = false): string => {
		const pattern =
			scale === 4
				? /^\d{1,10}(?:\.\d{1,4})?$/
				: scale === 2
					? /^\d{1,40}(?:\.\d{1,2})?$/
					: /^\d{1,22}(?:\.\d{1,8})?$/;
		const parsed = readString(key, pattern, allowNegative);
		if (!allowNegative && Number(parsed) < 0) throw error(400, `${key} cannot be negative`);
		return parsed;
	};
	// Older admin forms still include these fields; accept only the fixed supply.
	const fixedSupply = parseTradeAmount(FIXED_SUPPLY);
	for (const key of ['initialSupply', 'circulatingSupply']) {
		if (Object.hasOwn(fields, key) && parseTradeAmount(readDecimal(key, 8)) !== fixedSupply) {
			throw error(400, 'Initial and circulating supply are fixed at 1 billion tokens');
		}
	}

	const symbol = fields.symbol;
	if (typeof symbol !== 'string' || !/^[A-Z0-9]{2,10}$/.test(symbol)) {
		throw error(400, 'Symbol must be 2-10 uppercase letters or numbers');
	}
	const creatorValue = fields.creatorId;
	let creatorId: number | null = null;
	if (creatorValue !== null) {
		if (
			typeof creatorValue !== 'string' ||
			!/^\d+$/.test(creatorValue) ||
			!Number.isSafeInteger(Number(creatorValue)) ||
			Number(creatorValue) <= 0
		) {
			throw error(400, 'Creator ID must be a positive user ID or empty');
		}
		creatorId = Number(creatorValue);
	}
	const iconValue = fields.icon;
	if (
		iconValue !== null &&
		(typeof iconValue !== 'string' ||
			iconValue.length > 2048 ||
			(!/^https:\/\//i.test(iconValue) &&
				!(iconValue.startsWith('/') && !iconValue.startsWith('//') && !iconValue.includes('..')) &&
				!/^coins\/[A-Za-z0-9._/-]+$/.test(iconValue)))
	) {
		throw error(400, 'Icon must be a local path, stored coin icon key, HTTPS URL, or empty');
	}
	if (typeof fields.isLocked !== 'boolean') throw error(400, 'Invalid trading lock status');

	let tradingUnlocksAt: Date | null = null;
	if (fields.tradingUnlocksAt !== null) {
		if (
			typeof fields.tradingUnlocksAt !== 'string' ||
			!Number.isFinite(Date.parse(fields.tradingUnlocksAt))
		) {
			throw error(400, 'Trading unlock time must be a valid date or empty');
		}
		tradingUnlocksAt = new Date(fields.tradingUnlocksAt);
	}

	return {
		symbol,
		creatorId,
		marketCap: readDecimal('marketCap', 2),
		volume24h: readDecimal('volume24h', 2),
		change24h: readDecimal('change24h', 4, true),
		poolCoinAmount: readDecimal('poolCoinAmount', 8),
		poolBaseCurrencyAmount: readDecimal('poolBaseCurrencyAmount', 8),
		icon: iconValue as string | null,
		isLocked: fields.isLocked,
		tradingUnlocksAt
	};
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
	if (!name || name.length < 2 || name.length > 255 || /[\u0000-\u001f]/.test(name)) {
		throw error(400, 'Coin name must be 2-255 printable characters');
	}
	const fields = parseCoinFields(formData);
	const version = formData.get('expectedUpdatedAt');
	const expectedUpdatedAt = typeof version === 'string' ? Date.parse(version) : null;
	if (version !== null && !Number.isFinite(expectedUpdatedAt)) throw error(400, 'Invalid coin version');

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
		symbol: string;
		coin: {
			currentPrice: string;
			marketCap: string;
			change24h: string | null;
			volume24h: string | null;
			poolCoinAmount: string;
			poolBaseCurrencyAmount: string;
		};
		iconChanged: boolean;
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
					symbol: coin.symbol,
					icon: coin.icon,
					creatorId: coin.creatorId,
					circulatingSupply: coin.circulatingSupply,
					currentPrice: coin.currentPrice,
					marketCap: coin.marketCap,
					volume24h: coin.volume24h,
					change24h: coin.change24h,
					poolCoinAmount: coin.poolCoinAmount,
					poolBaseCurrencyAmount: coin.poolBaseCurrencyAmount,
					isLocked: coin.isLocked,
					deletedAt: coin.deletedAt,
					updatedAt: coin.updatedAt,
					tradingUnlocksAt: coin.tradingUnlocksAt
				})
				.from(coin)
				.where(eq(coin.symbol, symbol))
				.for('update')
				.limit(1);

			if (!currentCoin) throw error(404, 'Coin not found');
			if (currentCoin.deletedAt) throw error(409, 'Deleted coins cannot be edited');
			if (expectedUpdatedAt !== null && currentCoin.updatedAt.getTime() !== expectedUpdatedAt) {
				throw error(409, 'This market changed since you opened the editor. Open it again before saving.');
			}
			const nextSymbol = fields?.symbol ?? currentCoin.symbol;
			if (nextSymbol !== currentCoin.symbol) {
				const [symbolConflict] = await tx
					.select({ id: coin.id })
					.from(coin)
					.where(eq(coin.symbol, nextSymbol))
					.limit(1);
				if (symbolConflict) throw error(409, 'That coin symbol is already in use');
			}
			if (fields?.creatorId) {
				const [creator] = await tx
					.select({ id: user.id })
					.from(user)
					.where(eq(user.id, fields.creatorId))
					.limit(1);
				if (!creator) throw error(400, 'Creator user not found');
			}

			let priceMetrics: Awaited<ReturnType<typeof calculate24hMetrics>> | null = null;
			const nextPoolCoinAmount = fields?.poolCoinAmount ?? currentCoin.poolCoinAmount;
			let nextPoolBaseCurrencyAmount =
				fields?.poolBaseCurrencyAmount ?? currentCoin.poolBaseCurrencyAmount;
			let nextPrice = price === null ? Number(currentCoin.currentPrice) : Number(price);
			const reservesChanged =
				Number(nextPoolCoinAmount) !== Number(currentCoin.poolCoinAmount) ||
				Number(nextPoolBaseCurrencyAmount) !== Number(currentCoin.poolBaseCurrencyAmount);

			if ((Number(nextPoolCoinAmount) === 0) !== (Number(nextPoolBaseCurrencyAmount) === 0)) {
				throw error(400, 'Both liquidity reserves must be zero or both must be positive');
			}
			if (price !== null) {
				if (Number(nextPoolCoinAmount) <= 0) {
					throw error(400, 'Cannot set a price while the liquidity pool is empty');
				}
				const nextBaseReserve = Number(nextPoolCoinAmount) * Number(price);
				if (!Number.isFinite(nextBaseReserve) || nextBaseReserve >= 1e22) {
					throw error(400, 'Price is too high for the current liquidity pool');
				}
				nextPoolBaseCurrencyAmount = nextBaseReserve.toFixed(8);
			} else if (fields && reservesChanged && Number(nextPoolCoinAmount) > 0) {
				nextPrice = Number(nextPoolBaseCurrencyAmount) / Number(nextPoolCoinAmount);
			}
			if (!Number.isFinite(nextPrice) || nextPrice < 0 || nextPrice >= 1e22) {
				throw error(400, 'Coin price is outside the supported range');
			}

			const priceChanged = nextPrice !== Number(currentCoin.currentPrice);
			const marketCapWasEdited =
				fields !== null && Number(fields.marketCap) !== Number(currentCoin.marketCap);
			let nextMarketCap = Number(currentCoin.marketCap);

			if (marketCapWasEdited && fields) {
				nextMarketCap = Number(fields.marketCap);
			} else if (priceChanged) {
				nextMarketCap = Math.min(Number(currentCoin.circulatingSupply) * nextPrice, 1e38);
			}
			if (!Number.isFinite(nextMarketCap) || nextMarketCap < 0 || nextMarketCap >= 1e40) {
				throw error(400, 'Market cap is outside the supported range');
			}

			if (priceChanged) {
				await tx.insert(priceHistory).values({
					coinId: currentCoin.id,
					price: nextPrice.toFixed(8)
				});
				priceMetrics = await calculate24hMetrics(currentCoin.id, nextPrice, tx);
			}

			const nextVolume =
				fields && Number(fields.volume24h) !== Number(currentCoin.volume24h)
					? Number(fields.volume24h)
					: priceMetrics
						? Math.min(priceMetrics.volume24h, 1e38)
						: Number(currentCoin.volume24h ?? 0);
			const nextChange =
				fields && Number(fields.change24h) !== Number(currentCoin.change24h)
					? Number(fields.change24h)
					: (priceMetrics?.change24h ?? Number(currentCoin.change24h ?? 0));
			if (!Number.isFinite(nextVolume) || nextVolume < 0 || nextVolume >= 1e40) {
				throw error(400, '24-hour volume is outside the supported range');
			}
			if (!Number.isFinite(nextChange) || Math.abs(nextChange) >= 1e10) {
				throw error(400, '24-hour change is outside the supported range');
			}

			const shouldPublishPrice = fields !== null || price !== null;
			let priceUpdate: {
				currentPrice: number;
				marketCap: number;
				change24h: number;
				volume24h: number;
				poolCoinAmount: number;
				poolBaseCurrencyAmount: number;
				poolCoinAmountExact: string;
				poolBaseCurrencyAmountExact: string;
			} | null = shouldPublishPrice
				? {
						currentPrice: nextPrice,
						marketCap: nextMarketCap,
						change24h: nextChange,
						volume24h: nextVolume,
						poolCoinAmount: Number(nextPoolCoinAmount),
						poolBaseCurrencyAmount: Number(nextPoolBaseCurrencyAmount),
						poolCoinAmountExact: nextPoolCoinAmount,
						poolBaseCurrencyAmountExact: nextPoolBaseCurrencyAmount
					}
				: null;

			const iconValue = uploadedIconKey
				? uploadedIconKey
				: removeIcon
					? null
					: fields
						? fields.icon
						: currentCoin.icon;
			const lockUpdate =
				lockAction === 'lock'
					? { isLocked: true, tradingUnlocksAt: null }
					: lockAction === 'unlock'
						? { isLocked: false, tradingUnlocksAt: null }
						: {
								isLocked: fields?.isLocked ?? currentCoin.isLocked,
								tradingUnlocksAt: fields ? fields.tradingUnlocksAt : currentCoin.tradingUnlocksAt
							};

			const [updatedCoin] = await tx
				.update(coin)
				.set({
					name,
					symbol: nextSymbol,
					creatorId: fields ? fields.creatorId : currentCoin.creatorId,
					icon: iconValue,
					currentPrice: nextPrice.toFixed(8),
					marketCap: nextMarketCap.toFixed(2),
					volume24h: nextVolume.toFixed(2),
					change24h: nextChange.toFixed(4),
					poolCoinAmount: nextPoolCoinAmount,
					poolBaseCurrencyAmount: nextPoolBaseCurrencyAmount,
					isListed,
					...lockUpdate,
					updatedAt: new Date()
				})
				.where(eq(coin.id, currentCoin.id))
				.returning({
					currentPrice: coin.currentPrice,
					marketCap: coin.marketCap,
					change24h: coin.change24h,
					volume24h: coin.volume24h,
					poolCoinAmount: coin.poolCoinAmount,
					poolBaseCurrencyAmount: coin.poolBaseCurrencyAmount,
					updatedAt: coin.updatedAt
				});

			if (priceUpdate) {
				priceUpdate = {
					...priceUpdate,
					currentPrice: Number(updatedCoin.currentPrice),
					marketCap: Number(updatedCoin.marketCap),
					change24h: Number(updatedCoin.change24h ?? 0),
					volume24h: Number(updatedCoin.volume24h ?? 0),
					poolCoinAmount: Number(updatedCoin.poolCoinAmount),
					poolBaseCurrencyAmount: Number(updatedCoin.poolBaseCurrencyAmount),
					poolCoinAmountExact: updatedCoin.poolCoinAmount,
					poolBaseCurrencyAmountExact: updatedCoin.poolBaseCurrencyAmount
				};
			}

			return {
				previousIcon: currentCoin.icon,
				symbol: nextSymbol,
				coin: updatedCoin,
				iconChanged: iconValue !== currentCoin.icon,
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

	if (
		result.iconChanged &&
		result.previousIcon &&
		!result.previousIcon.startsWith('/') &&
		!/^https?:\/\//i.test(result.previousIcon)
	) {
		await deleteObject(result.previousIcon).catch((cleanupError) => {
			console.error('Failed to delete replaced coin icon:', cleanupError);
		});
	}

	if (result.priceUpdate) {
		const payload = JSON.stringify(result.priceUpdate);
		void redis
			.publish(`prices:${result.symbol}`, payload)
			.catch((publishError) =>
				console.error('Failed to publish admin price update:', publishError)
			);
		if (result.symbol !== symbol) {
			void redis
				.publish(`prices:${symbol}`, payload)
				.catch((publishError) =>
					console.error('Failed to publish old-symbol admin price update:', publishError)
				);
		}
	}

	return json({ success: true, symbol: result.symbol, coin: result.coin });
};

export const DELETE: RequestHandler = async ({ params, request }) => {
	await requireAdmin(request);
	const symbol = params.coinSymbol?.toUpperCase();
	const body = await request.json().catch(() => null);
	if (!symbol || body?.confirmSymbol !== symbol) throw error(400, 'Enter the exact coin symbol to confirm deletion');
	return json(await closeCoin(symbol));
};
