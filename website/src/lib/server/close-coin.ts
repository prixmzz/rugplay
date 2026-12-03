import { error } from '@sveltejs/kit';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { coin, notifications, user, userPortfolio, userWatchlist } from '$lib/server/db/schema';
import { formatTradeAmount, MAX_TRADE_UNITS, parseTradeAmount } from '$lib/utils/swap';
import { publishNotification } from '$lib/server/notification';
import { redis } from '$lib/server/redis';

export async function closeCoin(symbol: string) {
	const result = await db.transaction(async (tx) => {
		const [market] = await tx.select({ id: coin.id, name: coin.name, creatorId: coin.creatorId, cash: coin.poolBaseCurrencyAmount, deletedAt: coin.deletedAt })
			.from(coin).where(eq(coin.symbol, symbol)).for('update');
		if (!market) throw error(404, 'Coin not found');
		if (market.deletedAt) return null;
		const cash = parseTradeAmount(market.cash);
		if (cash === null) throw error(400, 'Cannot settle an invalid cash reserve');

		const holdings = await tx.select({ userId: userPortfolio.userId, quantity: userPortfolio.quantity }).from(userPortfolio)
			.where(and(eq(userPortfolio.coinId, market.id), gt(userPortfolio.quantity, '0'))).orderBy(asc(userPortfolio.userId));
		const owners = holdings.map((holding) => {
			const shares = parseTradeAmount(holding.quantity);
			if (!shares) throw error(400, 'Cannot settle invalid holdings');
			return { userId: holding.userId, shares };
		});
		if (owners.length === 0 && market.creatorId && cash > 0n) owners.push({ userId: market.creatorId, shares: 1n });
		const totalShares = owners.reduce((total, owner) => total + owner.shares, 0n);
		const payouts = owners.map((owner) => ({
			userId: owner.userId, value: cash * owner.shares / totalShares, remainder: cash * owner.shares % totalShares
		}));
		let unallocated = cash - payouts.reduce((total, payout) => total + payout.value, 0n);
		payouts.sort((a, b) => a.remainder === b.remainder ? a.userId - b.userId : a.remainder > b.remainder ? -1 : 1);
		for (const payout of payouts) {
			if (unallocated === 0n) break;
			payout.value += 1n;
			unallocated -= 1n;
		}

		// Trades and transfers lock users before the coin. Refuse busy wallets rather
		// than waiting on them while holding the coin lock.
		const wallets = payouts.length ? await tx.select({ id: user.id, balance: user.baseCurrencyBalance }).from(user)
			.where(inArray(user.id, payouts.map((payout) => payout.userId))).orderBy(asc(user.id)).for('update', { skipLocked: true }) : [];
		if (wallets.length !== payouts.length) throw error(409, 'Some holders are trading. Try deleting the coin again shortly.');
		const balanceByUser = new Map(wallets.map((wallet) => [wallet.id, parseTradeAmount(wallet.balance)]));

		const deletedAt = new Date();
		const notices: Array<{ userId: number; type: 'SYSTEM'; title: string; message: string; link: string; createdAt: Date }> = [];
		for (const payout of payouts) {
			const balance = balanceByUser.get(payout.userId);
			if (balance == null || balance + payout.value > MAX_TRADE_UNITS) throw error(400, 'A payout exceeds the supported wallet range');
			if (payout.value > 0n) await tx.update(user).set({ baseCurrencyBalance: formatTradeAmount(balance + payout.value), updatedAt: deletedAt })
				.where(eq(user.id, payout.userId));
			notices.push({
				userId: payout.userId, type: 'SYSTEM', title: `*${symbol} was deleted`,
				message: `An admin deleted ${market.name} (*${symbol}). Your ${holdings.length ? 'share of the pool' : 'remaining liquidity'} was paid out: $${formatTradeAmount(payout.value)}.`,
				link: `/coin/${symbol}`, createdAt: deletedAt
			});
		}
		await tx.delete(userPortfolio).where(eq(userPortfolio.coinId, market.id));
		await tx.delete(userWatchlist).where(eq(userWatchlist.coinId, market.id));
		await tx.update(coin).set({
			deletedAt, isListed: false, isLocked: true, tradingUnlocksAt: null, updatedAt: deletedAt,
			poolBaseCurrencyAmount: '0', poolCoinAmount: '0', currentPrice: '0', marketCap: '0', volume24h: '0', change24h: '0'
		}).where(eq(coin.id, market.id));
		for (let i = 0; i < notices.length; i += 500) await tx.insert(notifications).values(notices.slice(i, i + 500));
		return { notices, deletedAt, paid: formatTradeAmount(cash - unallocated) };
	});
	if (!result) return { alreadyDeleted: true, recipients: 0, paid: '0' };
	for (const notice of result.notices) {
		void publishNotification(String(notice.userId), notice.type, notice.title, notice.message, notice.link);
	}
	void redis.publish(`prices:${symbol}`, JSON.stringify({
		currentPrice: 0, marketCap: 0, change24h: 0, volume24h: 0, heldSupply: 0,
		poolCoinAmount: 0, poolBaseCurrencyAmount: 0, poolCoinAmountExact: '0', poolBaseCurrencyAmountExact: '0',
		deletedAt: result.deletedAt.toISOString()
	})).catch(console.error);
	return { alreadyDeleted: false, recipients: result.notices.length, paid: result.paid };
}
