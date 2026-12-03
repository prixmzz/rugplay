import type { RequestEvent } from './$types';
import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { coin, userPortfolio, user } from '$lib/server/db/schema';
import { and, asc, eq, desc, gt, lt, sql } from 'drizzle-orm';
import { validateSearchParams } from '$lib/utils/validation';
import { parseTradeAmount, quoteSwap, tradeAmountNumber } from '$lib/utils/swap';

export async function GET({ params, url }: Pick<RequestEvent, 'params' | 'url'>) {
    const coinSymbol = params.coinSymbol?.toUpperCase();
    const validator = validateSearchParams(url.searchParams);
    const limit = validator.getPositiveInt('limit', 50);
    const actor = url.searchParams.get('actor');

    if (!coinSymbol) {
        throw error(400, 'Coin symbol is required');
    }

    if (limit > 200) {
        throw error(400, 'Limit cannot exceed 200');
    }

    try {
        const [coinData] = await db
            .select({
                id: coin.id,
                symbol: coin.symbol,
                circulatingSupply: coin.circulatingSupply,
                poolCoinAmount: coin.poolCoinAmount,
                poolBaseCurrencyAmount: coin.poolBaseCurrencyAmount,
                currentPrice: coin.currentPrice
            })
            .from(coin)
            .where(eq(coin.symbol, coinSymbol))
            .limit(1);

        if (!coinData) {
            throw error(404, 'Coin not found');
        }

        const ownership = and(eq(userPortfolio.coinId, coinData.id), gt(userPortfolio.quantity, '0'), lt(userPortfolio.quantity, 'Infinity'));
        const [holders, [counts]] = await Promise.all([db
            .select({
                userId: user.id,
                username: user.username,
                name: user.name,
                image: user.image,
                isBot: user.isBot,
                quantity: userPortfolio.quantity
            })
            .from(userPortfolio)
            .innerJoin(user, eq(userPortfolio.userId, user.id))
            .where(and(ownership, actor === 'bot' ? eq(user.isBot, true) : actor === 'player' ? eq(user.isBot, false) : undefined))
            .orderBy(desc(userPortfolio.quantity), asc(userPortfolio.userId))
            .limit(limit),
            db.select({ all: sql<number>`count(*)`.mapWith(Number), bots: sql<number>`count(*) filter (where ${user.isBot})`.mapWith(Number) })
                .from(userPortfolio).innerJoin(user, eq(user.id, userPortfolio.userId)).where(ownership)
        ]);

        const totalCirculating = Number(coinData.circulatingSupply);
        const poolCoinAmount = Number(coinData.poolCoinAmount);
        const poolBaseCurrencyAmount = Number(coinData.poolBaseCurrencyAmount);
        const pool = {
            coins: parseTradeAmount(coinData.poolCoinAmount) ?? 0n,
            cash: parseTradeAmount(coinData.poolBaseCurrencyAmount) ?? 0n
        };

        const processedHolders = holders.map((holder, index) => {
            const quantity = Number(holder.quantity);
            const percentage = totalCirculating > 0 ? (quantity / totalCirculating) * 100 : 0;
            const sell = quoteSwap('SELL', parseTradeAmount(holder.quantity) ?? 0n, pool);
            const liquidationValue = sell ? tradeAmountNumber(sell.cashAmount) : 0;

            return {
                rank: index + 1,
                userId: holder.userId,
                username: holder.username,
                name: holder.name,
                image: holder.image,
                isBot: holder.isBot,
                quantity,
                percentage,
                liquidationValue
            };
        });

        return json({
            coinSymbol: coinData.symbol,
            totalHolders: counts.all,
            botHolders: counts.bots,
            circulatingSupply: totalCirculating,
            poolInfo: {
                coinAmount: poolCoinAmount,
                baseCurrencyAmount: poolBaseCurrencyAmount,
                currentPrice: Number(coinData.currentPrice)
            },
            holders: processedHolders
        });

    } catch (e) {
        if (e && typeof e === 'object' && 'status' in e) {
            throw e;
        }
        console.error('Unexpected error in holders API:', e);
        throw error(500, 'Internal server error');
    }
}
