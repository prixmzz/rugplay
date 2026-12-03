import type { RequestHandler } from './$types';
import { auth } from '$lib/auth';
import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { coin, userPortfolio, user, transaction, priceHistory } from '$lib/server/db/schema';
import { eq, and, asc } from 'drizzle-orm';
import { redis } from '$lib/server/redis';
import { calculate24hMetrics, notifyRugPull } from '$lib/server/amm';
import { heldSupply } from '$lib/server/market-value';
import { checkAndAwardAchievements } from '$lib/server/achievements';
import { SIDEBAR_TRADE_MIN_VALUE, SWAP_FEE_RATE } from '$lib/data/constants';
import { formatTradeAmount, MAX_TRADE_UNITS, parseTradeAmount, quoteSwap } from '$lib/utils/swap';

export const POST: RequestHandler = async ({ params, request }) => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) throw error(401, 'Not authenticated');

    const body = await request.json().catch(() => null);
    const type = body?.type;
    if (type !== 'BUY' && type !== 'SELL') throw error(400, 'Invalid transaction type');

    const amount = typeof body.amount === 'number' || typeof body.amount === 'string'
        ? parseTradeAmount(body.amount)
        : null;
    if (amount === null || amount === 0n) {
        throw error(400, 'Amount is outside the supported trading range');
    }

    const userId = Number(session.user.id);
    const normalizedSymbol = params.coinSymbol.toUpperCase();

    const result = await db.transaction(async (tx) => {
        const [account] = await tx.select({
            balance: user.baseCurrencyBalance,
            username: user.username,
            image: user.image,
            isBot: user.isBot
        }).from(user).where(eq(user.id, userId)).for('update');
        if (!account) throw error(404, 'User not found');

        const [market] = await tx.select().from(coin)
            .where(eq(coin.symbol, normalizedSymbol)).for('update');
        if (!market) throw error(404, 'Coin not found');
        if (!market.isListed) throw error(400, 'This coin is delisted and cannot be traded');

        const now = new Date();
        const expiredLock = market.isLocked && market.tradingUnlocksAt !== null && market.tradingUnlocksAt <= now;
        if (market.isLocked && !expiredLock && userId !== market.creatorId) {
            if (!market.tradingUnlocksAt) throw error(400, 'Trading is locked by an administrator.');
            const remainingSeconds = Math.ceil((market.tradingUnlocksAt.getTime() - now.getTime()) / 1000);
            throw error(400, `Trading is locked. Unlocks in ${remainingSeconds} seconds.`);
        }

        const balance = parseTradeAmount(account.balance);
        if (balance === null) throw error(400, 'Wallet balance is outside the supported trading range');
        const pool = {
            coins: parseTradeAmount(market.poolCoinAmount) ?? 0n,
            cash: parseTradeAmount(market.poolBaseCurrencyAmount) ?? 0n
        };
        if (pool.coins === 0n || pool.cash === 0n) throw error(400, 'The liquidity pool is empty');

        const position = and(eq(userPortfolio.userId, userId), eq(userPortfolio.coinId, market.id));
        const [holding] = await tx.select({ quantity: userPortfolio.quantity })
            .from(userPortfolio).where(position);
        const quantity = parseTradeAmount(holding?.quantity ?? '0');
        if (quantity === null) throw error(400, 'Coin balance is outside the supported trading range');

        if (type === 'BUY' && amount > balance) {
            throw error(400, `Insufficient funds. Available: $${formatTradeAmount(balance)}`);
        }
        if (type === 'SELL' && amount > quantity) {
            throw error(400, `Insufficient coins. Available: ${formatTradeAmount(quantity)} ${normalizedSymbol}`);
        }

        const quote = quoteSwap(type, amount, pool);
        if (!quote) throw error(400, 'Amount is too small or exceeds the pool’s trading range');

        const nextBalance = type === 'BUY' ? balance - quote.cashAmount : balance + quote.cashAmount;
        const nextQuantity = type === 'BUY' ? quantity + quote.coinAmount : quantity - quote.coinAmount;
        if (nextBalance > MAX_TRADE_UNITS || nextQuantity > MAX_TRADE_UNITS) {
            throw error(400, 'Trade would exceed the supported wallet or coin balance');
        }

        const newBalance = formatTradeAmount(nextBalance);
        const coinAmount = formatTradeAmount(quote.coinAmount);
        const cashAmount = formatTradeAmount(quote.cashAmount);
        const executionPrice = formatTradeAmount(quote.executionPrice);
        const currentPrice = formatTradeAmount(quote.storedPrice);
        const poolCoinAmountExact = formatTradeAmount(quote.nextPool.coins);
        const poolBaseCurrencyAmountExact = formatTradeAmount(quote.nextPool.cash);

        await tx.update(user).set({ baseCurrencyBalance: newBalance, updatedAt: now })
            .where(eq(user.id, userId));
        if (nextQuantity === 0n) {
            await tx.delete(userPortfolio).where(position);
        } else if (holding) {
            await tx.update(userPortfolio).set({ quantity: formatTradeAmount(nextQuantity), updatedAt: now })
                .where(position);
        } else {
            await tx.insert(userPortfolio).values({
                userId, coinId: market.id, quantity: formatTradeAmount(nextQuantity), updatedAt: now
            });
        }

        const [trade] = await tx.insert(transaction).values({
            userId, coinId: market.id, type, quantity: coinAmount,
            pricePerCoin: executionPrice, totalBaseCurrencyAmount: cashAmount, timestamp: now
        }).returning({ id: transaction.id, timestamp: transaction.timestamp });
        await tx.insert(priceHistory).values({ coinId: market.id, price: currentPrice, timestamp: now });

        const metrics = await calculate24hMetrics(market.id, quote.newPrice, tx);
        const marketCap = Math.min(Number(market.circulatingSupply) * quote.newPrice, 1e38);
        const volume24h = Math.min(metrics.volume24h, 1e38);
        const [updated] = await tx.update(coin).set({
            currentPrice,
            marketCap: marketCap.toString(),
            poolCoinAmount: poolCoinAmountExact,
            poolBaseCurrencyAmount: poolBaseCurrencyAmountExact,
            change24h: metrics.change24h.toString(),
            volume24h: volume24h.toString(),
            ...(expiredLock && { isLocked: false, tradingUnlocksAt: null }),
            updatedAt: now
        }).where(eq(coin.id, market.id)).returning({ cap: coin.marketCap, volume: coin.volume24h, heldSupply });

        return {
            quote, cashAmount, coinAmount, newBalance, market,
            change24h: type === 'BUY' ? Number(market.change24h ?? 0) : metrics.change24h,
            priceUpdateData: {
                currentPrice: Number(currentPrice),
                marketCap: Number(updated.cap),
                change24h: metrics.change24h,
                volume24h: Number(updated.volume),
                heldSupply: Number(updated.heldSupply),
                poolQuoteOnly: false,
                poolCoinAmount: Number(poolCoinAmountExact),
                poolBaseCurrencyAmount: Number(poolBaseCurrencyAmountExact),
                poolCoinAmountExact,
                poolBaseCurrencyAmountExact,
                updatedAt: now.toISOString()
            },
            tradeData: {
                id: trade.id,
                type,
                username: account.username,
                userImage: account.image || '',
                isBot: account.isBot,
                amount: Number(coinAmount),
                coinSymbol: normalizedSymbol,
                coinName: market.name,
                coinIcon: market.icon || '',
                totalValue: Number(cashAmount),
                price: Number(executionPrice),
                timestamp: trade.timestamp.getTime(),
                userId: userId.toString()
            }
        };
    });

    const { market, quote, tradeData } = result;
    void redis.publish(`prices:${normalizedSymbol}`, JSON.stringify(result.priceUpdateData)).catch(console.error);
    void redis.publish('trades:all', JSON.stringify({ type: 'all-trades', data: tradeData })).catch(console.error);
    if (tradeData.isBot || tradeData.totalValue >= SIDEBAR_TRADE_MIN_VALUE) {
        void redis.publish('trades:large', JSON.stringify({ type: 'live-trade', data: tradeData })).catch(console.error);
    }

    const selling = type === 'SELL';
    const feePaidExact = formatTradeAmount(quote.fee);
    if (selling && quote.priceImpact < -20 && tradeData.totalValue + Number(feePaidExact) > 1000) {
        void notifyRugPull(market, userId, quote.newPrice, quote.priceImpact);
    }

    checkAndAwardAchievements(userId, selling
        ? ['trading', 'wealth', 'creation', 'special']
        : ['trading', 'wealth', 'special'], {
        tradeType: type,
        tradeAmount: tradeData.totalValue,
        coinChange24h: result.change24h,
        newBalance: Number(result.newBalance),
        newPrice: quote.newPrice,
        oldPrice: quote.oldPrice,
        ...(selling && {
            coinCreatedAt: market.createdAt,
            firstInvestmentAt: await getFirstBuyTimestamp(userId, market.id)
        })
    });

    return json({
        success: true,
        type,
        ...(selling
            ? { coinsSold: tradeData.amount, totalReceived: tradeData.totalValue }
            : { coinsBought: tradeData.amount, totalCost: tradeData.totalValue }),
        coinAmountExact: result.coinAmount,
        cashAmountExact: result.cashAmount,
        feePaid: Number(feePaidExact),
        feePaidExact,
        feeRate: SWAP_FEE_RATE,
        newPrice: quote.newPrice,
        priceImpact: quote.priceImpact,
        newBalance: Number(result.newBalance),
        newBalanceExact: result.newBalance
    });
};

async function getFirstBuyTimestamp(userId: number, coinId: number): Promise<Date | undefined> {
    try {
        const [firstBuy] = await db.select({ timestamp: transaction.timestamp })
            .from(transaction)
            .where(and(eq(transaction.userId, userId), eq(transaction.coinId, coinId), eq(transaction.type, 'BUY')))
            .orderBy(asc(transaction.timestamp)).limit(1);
        return firstBuy?.timestamp;
    } catch {
        return undefined;
    }
}
