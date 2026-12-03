import { eq } from 'drizzle-orm';
import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { coin } from '$lib/server/db/schema';
import { getCoinChart } from '$lib/server/coin-chart';
import { CHART_TIMEFRAMES, isChartTimeframe } from '$lib/data/coin-chart';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url }) => {
	const requested = url.searchParams.get('timeframe');
	const timeframe = isChartTimeframe(requested) ? requested : '1m';
	const before = Number(url.searchParams.get('before'));
	if (!Number.isSafeInteger(before) || before <= 0 || before > Date.now() / 1000) {
		throw error(400, 'A valid "before" timestamp is required');
	}
	const [market] = await db.select({ id: coin.id }).from(coin).where(eq(coin.symbol, params.coinSymbol.toUpperCase()));
	if (!market) throw error(404, 'Coin not found');
	const { seconds } = CHART_TIMEFRAMES[timeframe];
	const result = await getCoinChart(market.id, timeframe, { before: Math.floor(before / seconds) * seconds });
	return json({ ...result, noMoreData: result.candlestickData.length === 0 });
};
