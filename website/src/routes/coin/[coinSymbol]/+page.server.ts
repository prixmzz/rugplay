import { error, isHttpError } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { isChartTimeframe, type CoinCandle, type CoinVolume } from '$lib/data/coin-chart';

export const load: PageServerLoad = async ({ params, url, fetch, cookies }) => {
    const { coinSymbol } = params;
    const timeframe = [url.searchParams.get('timeframe'), cookies.get('chart_timeframe')]
        .find(isChartTimeframe) ?? '1m';

    try {
        const response = await fetch(`/api/coin/${encodeURIComponent(coinSymbol)}?timeframe=${timeframe}`);
        
        if (!response.ok) {
            if (response.status === 404) {
                throw error(404, 'Coin not found');
            }
            throw error(500, 'Failed to load coin data');
        }

        const result = await response.json();
        
        return {
            coinSymbol,
            coin: result.coin,
            chartData: (result.candlestickData || []) as CoinCandle[],
            volumeData: (result.volumeData || []) as CoinVolume[],
            timeframe,
            oldestTimestamp: (result.oldestTimestamp ?? null) as number | null
        };
    } catch (e) {
        if (isHttpError(e)) throw e;
        console.error('Failed to fetch coin data:', e);
        throw error(500, 'Failed to load coin data');
    }
};
