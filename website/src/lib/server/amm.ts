import { db } from '$lib/server/db';
import { transaction, priceHistory, userPortfolio } from '$lib/server/db/schema';
import { eq, and, gte, sql } from 'drizzle-orm';
import { createNotification } from '$lib/server/notification';

export async function calculate24hMetrics(coinId: number, currentPrice: number, queryCtx: Pick<typeof db, 'select'> = db) {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [priceData] = await queryCtx
        .select({ price: priceHistory.price })
        .from(priceHistory)
        .where(and(
            eq(priceHistory.coinId, coinId),
            gte(priceHistory.timestamp, twentyFourHoursAgo)
        ))
        .orderBy(priceHistory.timestamp)
        .limit(1);

    let change24h = 0;
    if (priceData) {
        const priceFrom24hAgo = Number(priceData.price);
        if (priceFrom24hAgo > 0) {
            const raw = ((currentPrice - priceFrom24hAgo) / priceFrom24hAgo) * 100;
            change24h = Math.max(-9999999, Math.min(9999999, raw));
        }
    }

    const [volumeData] = await queryCtx
        .select({ volume: sql<string>`coalesce(sum(${transaction.totalBaseCurrencyAmount}), 0)` })
        .from(transaction)
        .where(and(
            eq(transaction.coinId, coinId),
            gte(transaction.timestamp, twentyFourHoursAgo)
        ));

    const volume24h = Number(volumeData.volume);

    return { change24h: Number(change24h.toFixed(4)), volume24h: Number(volume24h.toFixed(4)) };
}

export async function notifyRugPull(
    market: { id: number; name: string; symbol: string },
    userId: number,
    newPrice: number,
    priceImpact: number
) {
    try {
        const holders = await db.select({ userId: userPortfolio.userId, quantity: userPortfolio.quantity })
            .from(userPortfolio).where(eq(userPortfolio.coinId, market.id));

        for (const holder of holders) {
            if (holder.userId === userId || Number(holder.quantity) * newPrice <= 10) continue;
            await createNotification(
                holder.userId.toString(),
                'RUG_PULL',
                'Coin rugpulled!',
                `A coin you owned, ${market.name} (*${market.symbol}), crashed ${Math.abs(priceImpact).toFixed(1)}%!`,
                `/coin/${market.symbol}`
            );
        }
    } catch (error) {
        console.error('Error sending rug pull notifications:', error);
    }
}
