import { error, isHttpError } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d'];

export const load: PageServerLoad = async ({ params, url, fetch, cookies }) => {
    const { coinSymbol } = params;
    const timeframe = [url.searchParams.get('timeframe'), cookies.get('chart_timeframe')]
        .find((value) => value && TIMEFRAMES.includes(value)) ?? '1m';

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
            chartData: result.candlestickData || [],
            volumeData: result.volumeData || [],
            timeframe,
            oldestTimestamp: result.oldestTimestamp || null
        };
    } catch (e) {
        if (isHttpError(e)) throw e;
        console.error('Failed to fetch coin data:', e);
        throw error(500, 'Failed to load coin data');
    }
};
