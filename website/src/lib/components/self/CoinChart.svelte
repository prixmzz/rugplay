<script lang="ts">
	import { Activity, CandlestickChart, ChartArea, ChevronLeft, Crosshair, Radio } from 'lucide-svelte';
	import type { IChartApi, ISeriesApi, IRange, Time, UTCTimestamp } from 'lightweight-charts';
	import { mode } from 'mode-watcher';
	import { onMount, untrack } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Card from '$lib/components/ui/card';
	import { CHART_TIMEFRAMES, type ChartTimeframe, type CoinCandle, type CoinVolume } from '$lib/data/coin-chart';
	import { formatValue } from '$lib/utils';

	let {
		symbol, candles, volume, timeframe, loading, loadingOlder, canLoadOlder, connected, onTimeframe, onLoadOlder
	}: {
		symbol: string;
		candles: CoinCandle[];
		volume: CoinVolume[];
		timeframe: ChartTimeframe;
		loading: boolean;
		loadingOlder: boolean;
		canLoadOlder: boolean;
		connected: boolean;
		onTimeframe: (timeframe: ChartTimeframe) => void;
		onLoadOlder: () => void;
	} = $props();

	let view = $state<'candles' | 'price'>('candles');
	let showVolume = $state(true);
	let hoveredTime = $state<number | null>(null);
	let container = $state<HTMLDivElement>();
	let library = $state.raw<typeof import('lightweight-charts')>();
	let libraryError = $state(false);
	let chart = $state.raw<{
		api: IChartApi;
		candles: ISeriesApi<'Candlestick'>;
		price: ISeriesApi<'Area'>;
		volume: ISeriesApi<'Histogram'>;
	} | null>(null);
	let rendered: CoinCandle[] = [];
	let renderedTimeframe: ChartTimeframe | undefined;
	let adjusting = false;
	let legend = $derived(candles.find(point => point.time === hoveredTime) ?? candles.at(-1));
	let legendVolume = $derived(volume.find(point => point.time === legend?.time)?.volume ?? 0);
	const timeframes = Object.keys(CHART_TIMEFRAMES) as ChartTimeframe[];
	const priceLabels = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 });
	const dates = new Intl.DateTimeFormat('en-US', {
		month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short'
	});

	function formatPrice(price: number) {
		return price >= 1000 ? formatValue(price, true) : `$${priceLabels.format(price)}`;
	}

	onMount(() => {
		let mounted = true;
		void import('lightweight-charts').then(module => {
			if (mounted) library = module;
		}).catch(() => { if (mounted) libraryError = true; });
		return () => { mounted = false; };
	});

	$effect(() => {
		if (!container || !library) return;
		const { createChart, ColorType, CandlestickSeries, AreaSeries, HistogramSeries } = library;
		const api = createChart(container, {
			autoSize: true,
			layout: { background: { type: ColorType.Solid, color: 'transparent' }, attributionLogo: false },
			localization: { timeFormatter: (time: Time) => typeof time === 'number' ? dates.format(time * 1000) : String(time) },
			rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.25 } },
			timeScale: { borderVisible: false, rightOffset: 4, minBarSpacing: 3 },
			handleScroll: { vertTouchDrag: false }
		});
		const priceFormat = { type: 'custom' as const, minMove: 0.00000001, formatter: formatPrice };
		const candleSeries = api.addSeries(CandlestickSeries, {
			upColor: '#14b8a6', downColor: '#f87171', wickUpColor: '#14b8a6', wickDownColor: '#f87171',
			borderVisible: false, priceFormat
		});
		const priceSeries = api.addSeries(AreaSeries, {
			lineColor: '#818cf8', topColor: '#818cf860', bottomColor: '#818cf803', lineWidth: 2, priceFormat
		});
		const volumeSeries = api.addSeries(HistogramSeries, {
			priceScaleId: 'volume', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false
		});
		volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.81, bottom: 0 } });
		chart = { api, candles: candleSeries, price: priceSeries, volume: volumeSeries };

		api.subscribeCrosshairMove(({ time }) => { hoveredTime = typeof time === 'number' ? time : null; });
		api.timeScale().subscribeVisibleLogicalRangeChange(range => {
			if (!adjusting && range && range.from < 4) untrack(onLoadOlder);
		});
		return () => {
			api.remove();
			chart = null;
			rendered = [];
			renderedTimeframe = undefined;
			hoveredTime = null;
		};
	});

	$effect(() => {
		const dark = mode.current !== 'light';
		const grid = dark ? '#262631' : '#e7e8ee';
		chart?.api.applyOptions({
			layout: { textColor: dark ? '#a1a1b4' : '#565966' },
			grid: { vertLines: { color: grid }, horzLines: { color: grid } }
		});
	});

	$effect(() => {
		if (!chart) return;
		chart.candles.applyOptions({ visible: view === 'candles' });
		chart.price.applyOptions({ visible: view === 'price' });
		chart.volume.applyOptions({ visible: showVolume });
		chart.api.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: showVolume ? 0.25 : 0.08 } });
	});

	function latestRange(length: number): IRange<number> {
		return { from: Math.max(-2, length - 82), to: length + 3 };
	}

	function updatedRange(range: IRange<number>, next: CoinCandle[]): IRange<number> {
		const latest = rendered.at(-1)!.time;
		if (range.to >= rendered.length - 2 && next.at(-1)!.time > latest) {
			const previousEnd = next.findIndex(point => point.time === latest);
			if (previousEnd < 0) return latestRange(next.length);
			const offset = next.length - rendered.length;
			return { from: range.from + offset, to: range.to + offset };
		}
		const visible = Math.max(0, Math.min(rendered.length - 1, Math.floor(range.from)));
		const index = next.findIndex(point => point.time === rendered[visible]?.time);
		if (index < 0) return latestRange(next.length);
		return { from: range.from + index - visible, to: range.to + index - visible };
	}

	$effect(() => {
		if (!chart || !candles.length) return;
		const reset = timeframe !== renderedTimeframe;
		const scale = chart.api.timeScale();
		const range = rendered.length && !reset ? scale.getVisibleLogicalRange() : null;
		const nextRange = range ? updatedRange(range, candles) : latestRange(candles.length);
		const volumeByTime = new Map(volume.map(point => [point.time, point.volume]));
		adjusting = true;
		try {
			chart.api.applyOptions({ timeScale: { timeVisible: timeframe !== '1d' } });
			chart.candles.setData(candles.map(point => ({ ...point, time: point.time as UTCTimestamp })));
			chart.price.setData(candles.map(point => ({ time: point.time as UTCTimestamp, value: point.close })));
			chart.volume.setData(candles.map(point => ({
				time: point.time as UTCTimestamp, value: volumeByTime.get(point.time) ?? 0,
				color: point.close >= point.open ? '#14b8a666' : '#f8717177'
			})));
			scale.setVisibleLogicalRange(nextRange);
			rendered = candles;
			renderedTimeframe = timeframe;
			if (reset) hoveredTime = null;
		} finally {
			adjusting = false;
		}
	});

	function resetView() {
		chart?.api.timeScale().setVisibleLogicalRange(latestRange(candles.length));
	}
</script>

<Card.Root class="min-w-0 gap-3 overflow-hidden py-0">
	<Card.Header class="border-b p-4 sm:p-5">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<Card.Title class="flex items-center gap-2"><Activity class="text-primary size-5" /> Price chart</Card.Title>
			<span class="text-muted-foreground flex items-center gap-1.5 text-xs"><Radio class="size-3.5 {connected ? 'text-emerald-500' : ''}" /> {connected ? 'Live' : 'Snapshot mode'}</span>
		</div>
		<div class="mt-2 flex flex-wrap items-center justify-between gap-2">
			<div role="group" aria-label="Chart interval" class="flex flex-wrap gap-0.5 rounded-lg border p-0.5">
				{#each timeframes as value (value)}
					<Button size="sm" variant={timeframe === value ? 'secondary' : 'ghost'} class="h-8 px-2.5 font-mono" aria-pressed={timeframe === value} disabled={loading || !candles.length} onclick={() => onTimeframe(value)}>{value}</Button>
				{/each}
			</div>
			<div role="group" aria-label="Chart view" class="flex flex-wrap gap-0.5">
				<Button size="icon" variant={view === 'candles' ? 'secondary' : 'ghost'} class="size-8" title="Candlesticks" aria-label="Candlesticks" aria-pressed={view === 'candles'} onclick={() => view = 'candles'}><CandlestickChart /></Button>
				<Button size="icon" variant={view === 'price' ? 'secondary' : 'ghost'} class="size-8" title="Area price chart" aria-label="Area price chart" aria-pressed={view === 'price'} onclick={() => view = 'price'}><ChartArea /></Button>
				<Button size="sm" variant={showVolume ? 'secondary' : 'ghost'} class="h-8" aria-pressed={showVolume} onclick={() => showVolume = !showVolume}>Volume</Button>
				<Button size="icon" variant="ghost" class="size-8" title="Reset to latest" aria-label="Reset to latest" disabled={!chart} onclick={resetView}><Crosshair /></Button>
			</div>
		</div>
	</Card.Header>
	<Card.Content class="min-w-0 px-3 pb-3 sm:px-5" aria-busy={loading}>
		{#if candles.length && !libraryError}
			{#if legend}
				<div class="text-muted-foreground mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
					<time datetime={new Date(legend.time * 1000).toISOString()}>{dates.format(legend.time * 1000)}</time>
					{#each [['Open', legend.open], ['High', legend.high], ['Low', legend.low], ['Close', legend.close]] as [label, price]}
						<span>{label} <strong class="text-foreground font-mono font-medium">{formatPrice(Number(price))}</strong></span>
					{/each}
					{#if showVolume}<span>Volume <strong class="text-foreground font-mono font-medium">{formatValue(legendVolume, true)}</strong></span>{/if}
				</div>
			{/if}
			<div role="img" aria-label={`Price and trading volume chart for ${symbol}`} class="h-[330px] w-full sm:h-[475px] {loading ? 'pointer-events-none opacity-50' : ''}" bind:this={container}></div>
			<div class="mt-1 flex min-h-8 items-center justify-between gap-2">
				{#if loadingOlder || canLoadOlder}<Button size="sm" variant="ghost" disabled={loadingOlder || loading} onclick={onLoadOlder}><ChevronLeft /> {loadingOlder ? 'Loading history…' : 'Load older history'}</Button>{:else}<span></span>{/if}
				<span class="text-muted-foreground text-xs">Time in UTC · Volume in cash</span>
			</div>
		{:else}
			<div class="text-muted-foreground flex h-72 flex-col items-center justify-center gap-2 text-sm sm:h-96"><Activity class="size-8 opacity-60" />{libraryError ? 'The chart could not be loaded.' : 'No price history yet.'}</div>
		{/if}
	</Card.Content>
</Card.Root>
