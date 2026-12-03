export const CHART_TIMEFRAMES = {
	'1m': { seconds: 60, hours: 24 },
	'5m': { seconds: 300, hours: 24 },
	'15m': { seconds: 900, hours: 72 },
	'1h': { seconds: 3600, hours: 168 },
	'4h': { seconds: 14400, hours: 720 },
	'1d': { seconds: 86400, hours: 2160 }
} as const;

export type ChartTimeframe = keyof typeof CHART_TIMEFRAMES;

export function isChartTimeframe(value: string | null | undefined): value is ChartTimeframe {
	return !!value && Object.hasOwn(CHART_TIMEFRAMES, value);
}

export interface CoinCandle {
	time: number;
	open: number;
	high: number;
	low: number;
	close: number;
}

export interface CoinVolume {
	time: number;
	volume: number;
}
