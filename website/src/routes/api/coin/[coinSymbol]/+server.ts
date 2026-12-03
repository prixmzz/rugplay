import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { coin, user, priceHistory } from '$lib/server/db/schema';
import { eq, sql } from 'drizzle-orm';
import { heldSupply, isBotMarket, poolQuoteOnly } from '$lib/server/market-value';
import { getCoinChart } from '$lib/server/coin-chart';
import { CHART_TIMEFRAMES, isChartTimeframe } from '$lib/data/coin-chart';
import type { RequestEvent } from './$types';

export async function GET({ params, url }: Pick<RequestEvent, 'params' | 'url'>) {
	const symbol = params.coinSymbol.toUpperCase();
	const requested = url.searchParams.get('timeframe');
	const timeframe = isChartTimeframe(requested) ? requested : '1m';
	const from = Number(url.searchParams.get('from'));
	const { seconds } = CHART_TIMEFRAMES[timeframe];
	const start = Number.isSafeInteger(from) && from > 0 && from <= Date.now() / 1000
		? Math.floor(from / seconds) * seconds
		: undefined;

	const [market] = await db.select({
		id: coin.id,
		latestPriceTimestamp: sql<string | null>`(
			select ${priceHistory.timestamp} from ${priceHistory} where ${priceHistory.coinId} = ${coin.id}
			order by ${priceHistory.timestamp} desc limit 1
		)`,
		name: coin.name,
		symbol: coin.symbol,
		icon: coin.icon,
		currentPrice: coin.currentPrice,
		marketCap: coin.marketCap,
		volume24h: coin.volume24h,
		change24h: coin.change24h,
		poolCoinAmount: coin.poolCoinAmount,
		poolBaseCurrencyAmount: coin.poolBaseCurrencyAmount,
		circulatingSupply: coin.circulatingSupply,
		heldSupply,
		isBotMarket,
		poolQuoteOnly,
		initialSupply: coin.initialSupply,
		isListed: coin.isListed,
		deletedAt: coin.deletedAt,
		createdAt: coin.createdAt,
		updatedAt: coin.updatedAt,
		creatorId: coin.creatorId,
		creatorName: user.name,
		creatorUsername: user.username,
		creatorBio: user.bio,
		creatorImage: user.image,
		creatorNameColor: user.nameColor,
		tradingUnlocksAt: coin.tradingUnlocksAt,
		isLocked: coin.isLocked
	}).from(coin).leftJoin(user, eq(coin.creatorId, user.id)).where(eq(coin.symbol, symbol));
	if (!market) throw error(404, 'Coin not found');

	const { latestPriceTimestamp, ...coinData } = market;
	const latest = latestPriceTimestamp ? new Date(latestPriceTimestamp) : null;
	const chart = coinData.poolQuoteOnly || url.searchParams.get('snapshot') === 'quote' || !latest
		? { candlestickData: [], volumeData: [], oldestTimestamp: null }
		: await getCoinChart(market.id, timeframe, { latest, from: start });

	return json({
		coin: {
			...coinData,
			latestPriceAt: coinData.poolQuoteOnly ? null : latest,
			currentPrice: Number(coinData.currentPrice),
			marketCap: Number(coinData.marketCap),
			volume24h: Number(coinData.volume24h),
			change24h: Number(coinData.change24h),
			poolCoinAmount: Number(coinData.poolCoinAmount),
			poolBaseCurrencyAmount: Number(coinData.poolBaseCurrencyAmount),
			poolCoinAmountExact: coinData.poolCoinAmount,
			poolBaseCurrencyAmountExact: coinData.poolBaseCurrencyAmount,
			circulatingSupply: Number(coinData.circulatingSupply),
			heldSupply: Number(coinData.heldSupply),
			initialSupply: Number(coinData.initialSupply)
		},
		...chart,
		timeframe
	});
}
