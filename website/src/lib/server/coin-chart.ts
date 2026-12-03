import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { priceHistory, transaction } from '$lib/server/db/schema';
import { CHART_TIMEFRAMES, type ChartTimeframe } from '$lib/data/coin-chart';

export async function getCoinChart(
	coinId: number,
	timeframe: ChartTimeframe,
	{ latest, from, before }: { latest?: Date | null; from?: number; before?: number } = {}
) {
	const { seconds, hours } = CHART_TIMEFRAMES[timeframe];
	const end = before === undefined ? undefined : new Date(before * 1000);
	if (end) {
		const [point] = await db.select({ timestamp: priceHistory.timestamp }).from(priceHistory)
			.where(and(eq(priceHistory.coinId, coinId), lt(priceHistory.timestamp, end)))
			.orderBy(desc(priceHistory.timestamp)).limit(1);
		if (!point) return { candlestickData: [], volumeData: [], oldestTimestamp: null };
		latest = point.timestamp;
	}

	const windowMs = hours * 3600_000;
	const recent = (end?.getTime() ?? Date.now()) - windowMs;
	const anchor = latest && latest.getTime() < recent ? latest.getTime() - windowMs : recent;
	// Floor to the start of a bucket so every returned candle is complete up to the query time.
	const windowStart = Math.floor(anchor / (seconds * 1000)) * seconds;
	const start = new Date(Math.max(windowStart, from ?? windowStart) * 1000);
	const priceBucket = sql<number>`(floor(extract(epoch from ${priceHistory.timestamp}) / ${seconds}::int) * ${seconds}::int)::bigint`.mapWith(Number);
	const tradeBucket = sql<number>`(floor(extract(epoch from ${transaction.timestamp}) / ${seconds}::int) * ${seconds}::int)::bigint`.mapWith(Number);
	const candles = db.$with('candles').as(db.select({
		time: priceBucket.as('price_bucket'),
		open: sql<number>`(array_agg(${priceHistory.price} order by ${priceHistory.timestamp}, ${priceHistory.id}))[1]`.mapWith(Number).as('open'),
		high: sql<number>`max(${priceHistory.price})`.mapWith(Number).as('high'),
		low: sql<number>`min(${priceHistory.price})`.mapWith(Number).as('low'),
		close: sql<number>`(array_agg(${priceHistory.price} order by ${priceHistory.timestamp} desc, ${priceHistory.id} desc))[1]`.mapWith(Number).as('close')
	}).from(priceHistory).where(and(eq(priceHistory.coinId, coinId), gte(priceHistory.timestamp, start), end && lt(priceHistory.timestamp, end))).groupBy(sql`1`));
	const volume = db.$with('cash_volume').as(db.select({
		time: tradeBucket.as('trade_bucket'),
		volume: sql<number>`sum(${transaction.totalBaseCurrencyAmount})`.mapWith(Number).as('volume')
	}).from(transaction).where(and(eq(transaction.coinId, coinId), gte(transaction.timestamp, start),
		end && lt(transaction.timestamp, end), inArray(transaction.type, ['BUY', 'SELL']))).groupBy(sql`1`));
	const rows = await db.with(candles, volume).select({
		time: candles.time, open: candles.open, high: candles.high, low: candles.low, close: candles.close, volume: volume.volume
	}).from(candles).leftJoin(volume, eq(candles.time, volume.time)).orderBy(candles.time);

	return {
		candlestickData: rows.map(({ volume, ...candle }) => candle),
		volumeData: rows.map(({ time, volume }) => ({ time, volume: volume ?? 0 })),
		oldestTimestamp: rows[0]?.time ?? null
	};
}
