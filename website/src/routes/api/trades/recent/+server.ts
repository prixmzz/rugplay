import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { transaction, user, coin } from '$lib/server/db/schema';
import { and, desc, gte, eq, inArray, or, type SQL } from 'drizzle-orm';
import { validateSearchParams } from '$lib/utils/validation';

export async function GET({ url }) {
    const params = validateSearchParams(url.searchParams);
    const requestedLimit = params.getPositiveInt('limit', 100);
    const limit = Math.min(requestedLimit, 1000);
    const minValue = params.getNonNegativeFloat('minValue', 0);
    const actor = url.searchParams.get('actor');
    const includeBotSwaps = url.searchParams.get('includeBotSwaps') === 'true';
    const minimum = gte(transaction.totalBaseCurrencyAmount, minValue.toString());

    const botSwap = and(eq(user.isBot, true), inArray(transaction.type, ['BUY', 'SELL']));
    const filter = and(
        actor === 'bot' ? botSwap : actor === 'player' ? eq(user.isBot, false) : undefined,
        minValue > 0 ? (includeBotSwaps ? or(minimum, botSwap) : minimum) : undefined
    );
    function selectTrades(where: SQL | undefined, size: number) {
        return db
            .select({
                id: transaction.id,
                type: transaction.type,
                username: user.username,
                userImage: user.image,
                isBot: user.isBot,
                amount: transaction.quantity,
                coinSymbol: coin.symbol,
                coinName: coin.name,
                coinIcon: coin.icon,
                totalValue: transaction.totalBaseCurrencyAmount,
                price: transaction.pricePerCoin,
                timestamp: transaction.timestamp,
                userId: transaction.userId
            })
            .from(transaction)
            .innerJoin(user, eq(user.id, transaction.userId))
            .innerJoin(coin, eq(coin.id, transaction.coinId))
            .where(where)
            .orderBy(desc(transaction.timestamp), desc(transaction.id))
            .limit(size);
    }

    try {
        const trades = await selectTrades(filter, limit);
        if (includeBotSwaps && (!actor || actor === 'all') && !trades.some(trade => trade.isBot)) {
            const [latestBot] = await selectTrades(and(botSwap, gte(transaction.timestamp, new Date(Date.now() - 3600_000))), 1);
            if (latestBot) trades.splice(limit - 1, 1, latestBot);
        }

        const formattedTrades = trades.map(trade => ({
            id: trade.id,
            type: trade.type,
            username: trade.username,
            userImage: trade.userImage,
            isBot: trade.isBot,
            amount: Number(trade.amount),
            coinSymbol: trade.coinSymbol,
            coinName: trade.coinName,
            coinIcon: trade.coinIcon,
            totalValue: Number(trade.totalValue),
            price: Number(trade.price),
            timestamp: trade.timestamp.getTime(),
            userId: trade.userId?.toString() ?? ''
        }));

        return json({ trades: formattedTrades });
    } catch (cause) {
        console.error('Error fetching recent trades:', cause);
        throw error(500, 'Could not load recent trades');
    }
}
