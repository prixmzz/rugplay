<script lang="ts">
	import { onMount } from 'svelte';
	import { hierarchy, treemap } from 'd3-hierarchy';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as Card from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Activity01Icon,
		Analytics01Icon,
		ChartColumnIcon,
		FullScreenIcon,
	} from '@hugeicons/core-free-icons';
	import { formatChange, formatPrice, formatValue } from '$lib/utils';
	import { observeRealtime } from '$lib/stores/websocket';
	import { Button } from '$lib/components/ui/button';
	import SEO from '$lib/components/self/SEO.svelte';

	interface CoinData {
		symbol: string;
		name: string;
		currentPrice: number;
		marketCap: number;
		isBotMarket?: boolean;
		priceChange24h: number;
		volume24h: number;
	}

	let coins: CoinData[] = $state([]);
	let isLoading = $state(true);
	let error = $state<string | null>(null);
	let lastUpdated = $state<Date>(new Date());
	let isLiveUpdatesEnabled = $state(true);
	let isFullscreen = $state(false);
	let fullscreenContainer: HTMLDivElement;
	let chartWidth = $state(0);
	let chartHeight = $state(0);
	let hoveredSymbol = $state<string | null>(null);
	let focusedSymbol = $state<string | null>(null);

	interface TileData {
		coin?: CoinData;
		weight?: number;
		children?: TileData[];
	}

	let tileWeights = $derived.by(() => {
		const caps = coins.map(({ marketCap }) => Number.isFinite(marketCap) && marketCap > 0 ? marketCap : 0);
		const largest = Math.max(0, ...caps);
		const weights = caps.map((cap) => largest > 0 ? Math.sqrt(cap / largest) : 1);
		const total = weights.reduce((sum, weight) => sum + weight, 0);
		// Share 60% of the chart evenly; use the rest to show relative market size.
		return weights.map((weight) => 60 / weights.length + 40 * weight / total);
	});

	let tiles = $derived.by(() => {
		if (!chartWidth || !chartHeight || coins.length === 0) return [];

		const root = hierarchy<TileData>({
			children: coins.map((coin, index) => ({ coin, weight: tileWeights[index] }))
		}).sum((node) => node.weight ?? 0);
		const layout = treemap<TileData>().size([chartWidth, chartHeight]).paddingInner(1).round(true);
		return layout(root).leaves().flatMap(({ data, x0, x1, y0, y1 }) => {
			if (!data.coin || x1 <= x0 || y1 <= y0) return [];
			return [{ coin: data.coin, x: x0, y: y0, width: x1 - x0, height: y1 - y0 }];
		});
	});
	let selectedTile = $derived(tiles.find(({ coin }) => coin.symbol === (hoveredSymbol ?? focusedSymbol)));

	function tileColor(change: number): string {
		if (Math.abs(change) < 0.5) return 'rgba(107, 114, 128, 0.3)';
		const alpha = 0.3 + Math.min(Math.abs(change) / 100, 1) * 0.7;
		const base = change >= 0 ? '16,163,74' : '220,38,38';
		return `rgba(${base},${alpha})`;
	}


	$effect(() => {
		function handleFullscreenChange() {
			isFullscreen = !!document.fullscreenElement;
		}

		document.addEventListener('fullscreenchange', handleFullscreenChange);
		document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
		document.addEventListener('mozfullscreenchange', handleFullscreenChange);
		document.addEventListener('MSFullscreenChange', handleFullscreenChange);

		return () => {
			document.removeEventListener('fullscreenchange', handleFullscreenChange);
			document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
			document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
			document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
		};
	});

	async function toggleFullscreen() {
		if (!document.fullscreenElement) {
			try {
				await fullscreenContainer.requestFullscreen();
			} catch (err) {
				console.error('Error attempting to enable fullscreen:', err);
			}
		} else {
			try {
				await document.exitFullscreen();
			} catch (err) {
				console.error('Error attempting to exit fullscreen:', err);
			}
		}
	}

	async function fetchCoins() {
		try {
			if (coins.length === 0) {
				isLoading = true;
			}
			error = null;

			const response = await fetch('/api/market?limit=100', { signal: AbortSignal.timeout(8000) });
			if (!response.ok) {
				throw new Error('Failed to fetch coins data');
			}

			const data = await response.json();
			coins = data.coins
				.filter((coin: CoinData) => !coin.isBotMarket || coin.marketCap > 0)
				.map((coin: any) => ({
					symbol: coin.symbol,
					name: coin.name,
					currentPrice: coin.currentPrice,
					marketCap: coin.marketCap,
					isBotMarket: coin.isBotMarket,
					priceChange24h: coin.change24h,
					volume24h: coin.volume24h
				}));

			lastUpdated = new Date();
		} catch (err) {
			error = err instanceof Error ? err.message : 'An error occurred';
			console.error('Error fetching coins:', err);
		} finally {
			isLoading = false;
		}
	}

	onMount(() => {
		fetchCoins();
		return observeRealtime(() => { if (isLiveUpdatesEnabled) return fetchCoins(); }, { market: true });
	});
</script>

<SEO 
	title="Treemap - Rugplay"
	description="Interactive virtual cryptocurrency market treemap visualization. View simulated market cap and 24h price changes for all coins in our trading game's visual treemap format."
	keywords="virtual cryptocurrency treemap, market visualization game, crypto market cap simulation, price changes game, market analysis simulator"
/>

<div
	bind:this={fullscreenContainer}
	class="treemap-container {isFullscreen ? 'fullscreen-mode' : ''}"
>
	<div class="container mx-auto py-8 sm:px-4 {isFullscreen ? 'fullscreen-content' : ''}">
		<div class="mb-6">
			<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
				<div class="flex min-w-0 items-center gap-3">
					<HugeiconsIcon icon={Analytics01Icon} class="h-6 w-6" />
					<h1 class="text-2xl font-bold">Market Treemap</h1>
				</div>
				<div class="flex items-center gap-2">
					<Button
						variant="outline"
						size="sm"
						onclick={() => (isLiveUpdatesEnabled = !isLiveUpdatesEnabled)}
						class={isLiveUpdatesEnabled
							? 'border-green-500 text-green-500'
							: 'border-red-500 text-red-500'}
					>
						{#if isLiveUpdatesEnabled}
							<HugeiconsIcon icon={Activity01Icon} class="h-4 w-4" />
							Live
						{:else}
							<HugeiconsIcon icon={Activity01Icon} class="h-4 w-4" />
							Paused
						{/if}
					</Button>
					<Button
						variant="outline"
						size="sm"
						onclick={toggleFullscreen}
						aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
					>
						<HugeiconsIcon icon={FullScreenIcon} class="h-4 w-4" />
						<span class="hidden sm:inline">{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
					</Button>
				</div>
			</div>
			<p class="text-muted-foreground">
			Tile sizes are scaled by market value. Bot listings are sized by holder proceeds and appear once they have value outside the pool. Color shows 24h price change.
			</p>
			{#if coins.length > 0}
				<p class="text-muted-foreground mt-1 text-sm">
					Last updated: {lastUpdated.toLocaleTimeString()}
				</p>
			{/if}
		</div>

		{#if isLoading && coins.length === 0}
			<Card.Root>
				<Card.Header>
					<Card.Title class="flex items-center gap-2">
						<Skeleton class="h-5 w-5" />
						<Skeleton class="h-6 w-48" />
					</Card.Title>
					<Card.Description>
						<Skeleton class="h-4 w-64" />
					</Card.Description>
				</Card.Header>
				<Card.Content>
					<Skeleton class="h-[600px] w-full" />
				</Card.Content>
			</Card.Root>
		{:else if error}
			<Card.Root>
				<Card.Content class="p-8 text-center">
					<div class="text-muted-foreground mb-4">
						<HugeiconsIcon icon={ChartColumnIcon} class="mx-auto mb-2 h-12 w-12 opacity-50" />
						<p class="text-lg font-medium">Failed to load treemap</p>
						<p class="text-sm">{error}</p>
					</div>
					<Button onclick={fetchCoins}>Try Again</Button>
				</Card.Content>
			</Card.Root>
		{:else if coins.length === 0}
			<Card.Root>
				<Card.Content class="p-8 text-center">
					<div class="text-muted-foreground">
						<HugeiconsIcon icon={ChartColumnIcon} class="mx-auto mb-2 h-12 w-12 opacity-50" />
						<p class="text-lg font-medium">No markets with value to display</p>
						<p class="text-sm">Bot listings appear here once their tokens are held outside the pool.</p>
					</div>
				</Card.Content>
			</Card.Root>
		{:else}
			<Card.Root>
				<Card.Content class="p-6">
					<div class="text-muted-foreground mb-4 flex flex-wrap gap-4 text-sm">
						<div class="flex items-center gap-2">
							<div class="h-3 w-3 rounded bg-green-500"></div>
							<span>Positive 24h change</span>
						</div>
						<div class="flex items-center gap-2">
							<div class="h-3 w-3 rounded bg-red-500"></div>
							<span>Negative 24h change</span>
						</div>
						<Badge variant="outline" class="ml-auto">
							{coins.length} coins
						</Badge>
					</div>
					<div
						class="relative isolate w-full"
						style:height={isFullscreen ? 'max(240px, calc(100dvh - 230px))' : '600px'}
						bind:clientWidth={chartWidth}
						bind:clientHeight={chartHeight}
					>
						{#each tiles as tile (tile.coin.symbol)}
							<a
								href={`/coin/${encodeURIComponent(tile.coin.symbol)}`}
								class="absolute flex items-center justify-center overflow-hidden rounded-sm px-1 text-xs font-bold text-white hover:brightness-125 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
								aria-label={`${tile.coin.name} (${tile.coin.symbol})`}
								aria-describedby={selectedTile === tile ? 'market-tile-tooltip' : undefined}
								style:left={`${tile.x}px`}
								style:top={`${tile.y}px`}
								style:width={`${tile.width}px`}
								style:height={`${tile.height}px`}
								style:background-color={tileColor(tile.coin.priceChange24h)}
								onpointerenter={() => (hoveredSymbol = tile.coin.symbol)}
								onpointerleave={() => (hoveredSymbol = null)}
								onfocus={() => (focusedSymbol = tile.coin.symbol)}
								onblur={() => (focusedSymbol = null)}
							>
								{#if tile.width >= 24 && tile.height >= 16}
									<span class="truncate">{tile.coin.symbol}</span>
								{/if}
							</a>
						{/each}
						{#if selectedTile}
							{@const coin = selectedTile.coin}
							<div
								id="market-tile-tooltip"
								role="tooltip"
								class="bg-card pointer-events-none absolute z-20 w-56 max-w-[calc(100%-1rem)] rounded-md border p-3 shadow-lg"
								style:left={`${Math.max(8, Math.min(selectedTile.x + 8, chartWidth - 232))}px`}
								style:top={`${Math.max(8, Math.min(selectedTile.y + 8, chartHeight - 150))}px`}
							>
								<p class="font-semibold">*{coin.symbol}</p>
								<p class="text-muted-foreground mb-2 truncate text-sm">{coin.name}</p>
								<dl class="grid grid-cols-[1fr_auto] gap-x-2 text-xs">
									<dt>Price</dt><dd class="font-mono">${formatPrice(coin.currentPrice)}</dd>
									<dt>{coin.isBotMarket ? 'Holder value' : 'Market Cap'}</dt><dd class="font-mono">{formatValue(coin.marketCap)}</dd>
									<dt>24h Volume</dt><dd class="font-mono">{formatValue(coin.volume24h)}</dd>
									<dt>24h Change</dt><dd class="font-mono {coin.priceChange24h >= 0 ? 'text-green-500' : 'text-red-500'}">{formatChange(coin.priceChange24h)}</dd>
								</dl>
							</div>
						{/if}
					</div>
				</Card.Content>
			</Card.Root>
		{/if}
	</div>
</div>

<style>
	.treemap-container.fullscreen-mode {
		background: hsl(var(--background));
		padding: 1rem;
		height: 100vh;
		overflow: hidden;
	}

	.treemap-container.fullscreen-mode .container {
		max-width: none;
		padding: 0;
		height: 100%;
		display: flex;
		flex-direction: column;
	}

	.treemap-container.fullscreen-mode .fullscreen-content {
		height: 100%;
		display: flex;
		flex-direction: column;
		padding: 1rem 0;
	}

	.treemap-container.fullscreen-mode .mb-6 {
		margin-bottom: 1rem;
		flex-shrink: 0;
	}

	.treemap-container.fullscreen-mode :global(.card) {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.treemap-container.fullscreen-mode :global(.card .card-content) {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	:global(.fullscreen-mode) {
		z-index: 9999;
	}
</style>
