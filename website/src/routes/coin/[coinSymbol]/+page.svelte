<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import * as Avatar from '$lib/components/ui/avatar';
	import * as HoverCard from '$lib/components/ui/hover-card';
	import TradeModal from '$lib/components/self/TradeModal.svelte';
	import AdminCoinManageDialog from '$lib/components/self/AdminCoinManageDialog.svelte';
	import CommentSection from '$lib/components/self/CommentSection.svelte';
	import UserProfilePreview from '$lib/components/self/UserProfilePreview.svelte';
	import UserName from '$lib/components/self/UserName.svelte';
	import TopHolders from '$lib/components/self/TopHolders.svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		TradeUpIcon,
		TradeDownIcon,
		MoneyBag02Icon,
		Coins01Icon,
		Analytics01Icon,
		StarIcon
	} from '@hugeicons/core-free-icons';
	import { browser } from '$app/environment';
	import { haptic } from '$lib/stores/haptics';
	import Kbd from '$lib/components/self/Kbd.svelte';
	import { goto } from '$app/navigation';
	import { toast } from 'svelte-sonner';
	import CoinIcon from '$lib/components/self/CoinIcon.svelte';
	import CoinChart from '$lib/components/self/CoinChart.svelte';
	import { USER_DATA } from '$lib/stores/user-data';
	import { fetchPortfolioSummary } from '$lib/stores/portfolio-data';
	import { getPublicUrl } from '$lib/utils.js';
	import { coalescedRefresh } from '$lib/utils/coalesced-refresh';
	import { SWAP_FEE_RATE } from '$lib/data/constants';
	import type { ChartTimeframe, CoinCandle, CoinVolume } from '$lib/data/coin-chart';
	import { Calendar, Coins, Info, Layers3 } from 'lucide-svelte';
	import { parseTradeAmount, quoteSwap, tradeAmountNumber } from '$lib/utils/swap';
	import { websocketController, observeRealtime, type PriceUpdate, isConnectedStore } from '$lib/stores/websocket';
	import SEO from '$lib/components/self/SEO.svelte';
	import SignInConfirmDialog from '$lib/components/self/SignInConfirmDialog.svelte';
	import { onMount, untrack } from 'svelte';

	const { data } = $props();
	const initialData = untrack(() => data);
	let coinSymbol = $derived(data.coinSymbol);
	let coin = $state(initialData.coin);
	let chartLoading = $state(false);
	let holdersRefreshKey = $state(0);
	let chartData = $state(initialData.chartData);
	let volumeData = $state(initialData.volumeData);
	let oldestTimestamp = $state<number | null>(initialData.oldestTimestamp ?? null);
	let isLoadingHistory = $state(false);
	let noMoreHistory = $state(false);
	let userHoldingExact = $state<string | number>(0);
	let userHolding = $derived(Number(userHoldingExact));
	let userCostBasis = $state(0);
	let chartVersion = 0;
	let historyVersion = 0;
	let refreshCoin: (() => void) | undefined;
	let tradeOpen = $state(false);
	let adminManageOpen = $state(false);
	let tradeType = $state<'BUY' | 'SELL'>('BUY');

	function openTrade(side: 'BUY' | 'SELL') {
		tradeType = side;
		tradeOpen = true;
	}
	let selectedTimeframe = $state(initialData.timeframe);
	let shouldSignIn = $state(false);

	let watched = $state(false);
	let watchBusy = $state(false);

	let holdingController: AbortController | null = null;
	let countdown = $state<number | null>(null);
	let unlockAt = $derived(coin?.isLocked ? coin.tradingUnlocksAt : null);

	$effect(() => {
		chartVersion++;
		historyVersion++;
		coin = data.coin;
		chartData = data.chartData;
		volumeData = data.volumeData;
		oldestTimestamp = data.oldestTimestamp ?? null;
		noMoreHistory = false;
		isLoadingHistory = false;
		chartLoading = false;
		selectedTimeframe = data.timeframe;
	});

	$effect(() => {
		const symbol = coinSymbol.toUpperCase();
		const controller = new AbortController();
		const task = coalescedRefresh(() => loadCoinData({ quiet: true, signal: controller.signal }), 1000);
		refreshCoin = task.request;
		websocketController.setCoin(symbol);
		websocketController.subscribeToPriceUpdates(symbol, handlePriceUpdate);
		return () => {
			websocketController.unsubscribeFromPriceUpdates(symbol);
			websocketController.setCoin('@global');
			controller.abort();
			task.stop();
		};
	});

	$effect(() => {
		userHoldingExact = 0;
		userCostBasis = 0;
		void loadUserHolding();
		return () => holdingController?.abort();
	});

	$effect(() => {
		const symbol = coinSymbol;
		watched = false;
		if (!$USER_DATA?.id) return;

		const controller = new AbortController();
		fetch(`/api/watchlist/${encodeURIComponent(symbol)}`, { signal: controller.signal })
			.then((response) => (response.ok ? response.json() : null))
			.then((result) => {
				if (result && !controller.signal.aborted) watched = result.watched;
			})
			.catch(() => {});
		return () => controller.abort();
	});

	async function toggleWatch() {
		if (!$USER_DATA) {
			shouldSignIn = true;
			return;
		}
		if (watchBusy) return;

		const symbol = coinSymbol;
		const next = !watched;
		watchBusy = true;
		watched = next;
		haptic.trigger('selection');
		try {
			const response = await fetch(`/api/watchlist/${encodeURIComponent(symbol)}`, {
				method: next ? 'POST' : 'DELETE'
			});
			if (!response.ok) {
				const result = await response.json().catch(() => null);
				throw new Error(result?.message || 'Failed to update watchlist');
			}
			if (symbol === coinSymbol) {
				toast.success(
					next
						? `Added *${coin.symbol} to your watchlist`
						: `Removed *${coin.symbol} from your watchlist`
				);
			}
		} catch (e) {
			if (symbol === coinSymbol) watched = !next;
			toast.error((e as Error).message);
		} finally {
			watchBusy = false;
		}
	}

	$effect(() => {
		if (!unlockAt) {
			countdown = null;
			return;
		}
		const unlockTime = new Date(unlockAt).getTime();
		const updateCountdown = () => {
			const remaining = Math.max(0, Math.ceil((unlockTime - Date.now()) / 1000));
			countdown = remaining;
			if (!remaining) clearInterval(interval);
		};
		const interval = setInterval(updateCountdown, 1000);
		updateCountdown();
		return () => clearInterval(interval);
	});

	async function loadCoinData({ timeframe, quiet = false, signal }: {
		timeframe?: ChartTimeframe;
		quiet?: boolean;
		signal?: AbortSignal;
	} = {}) {
		if (quiet && chartLoading) return false;
		const symbol = coinSymbol;
		const version = ++chartVersion;
		const params = new URLSearchParams({ timeframe: timeframe ?? selectedTimeframe });
		const last = chartData.at(-1)?.time;
		if (!timeframe && last) params.set('from', String(last));
		const timeout = AbortSignal.timeout(8000);
		try {
			const response = await fetch(`/api/coin/${encodeURIComponent(symbol)}?${params}`, {
				cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout
			});
			if (!response.ok) throw new Error(response.status === 404 ? 'Coin not found' : 'Failed to load coin data');
			const result = await response.json();
			if (symbol !== coinSymbol || version !== chartVersion || signal?.aborted) return false;
			if (!coin?.updatedAt || !result.coin.updatedAt || result.coin.updatedAt >= coin.updatedAt) coin = result.coin;
			const candles: CoinCandle[] = result.candlestickData;
			const volume: CoinVolume[] = result.volumeData;
			if (timeframe) {
				historyVersion++;
				selectedTimeframe = timeframe;
				isLoadingHistory = false;
				noMoreHistory = false;
				chartData = candles;
				volumeData = volume;
			} else if (candles.length) {
				const start = candles[0].time;
				chartData = [...chartData.filter(point => point.time < start), ...candles];
				volumeData = [...volumeData.filter(point => point.time < start), ...volume];
			}
			oldestTimestamp = chartData[0]?.time ?? null;
			return true;
		} catch (error) {
			if (!quiet && symbol === coinSymbol) toast.error((error as Error).message);
			return false;
		}
	}

	onMount(() => {
		const refreshMarket = observeRealtime(() => refreshCoin?.());
		const refreshAccount = observeRealtime(loadUserHolding, { account: true });
		return () => { refreshMarket(); refreshAccount(); };
	});

	async function loadUserHolding() {
		holdingController?.abort();
		const userId = $USER_DATA?.id;
		const symbol = coinSymbol;
		if (!userId) {
			userHoldingExact = 0;
			return;
		}
		const controller = new AbortController();
		holdingController = controller;

		try {
			const response = await fetch(`/api/portfolio/holding/${encodeURIComponent(symbol)}`, {
				signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
			});
			if (response.ok) {
				const result = await response.json();
				if (!controller.signal.aborted && $USER_DATA?.id === userId && coinSymbol === symbol) {
					userHoldingExact = result.quantityExact ?? result.quantity;
					userCostBasis = result.costBasis ?? 0;
				}
			}
		} catch (e) {
			if (!controller.signal.aborted) console.error('Failed to load user holding:', e);
		}
	}
	async function handleTradeSuccess() {
		holdersRefreshKey += 1;
		refreshCoin?.();
		await Promise.all([loadUserHolding(), fetchPortfolioSummary()]);
	}
	function handlePriceUpdate(priceUpdate: PriceUpdate) {
		if (coin && priceUpdate.coinSymbol === coinSymbol.toUpperCase()) {
			if (coin.deletedAt && !priceUpdate.deletedAt) return;
			if (!priceUpdate.deletedAt && coin.updatedAt && priceUpdate.updatedAt && priceUpdate.updatedAt < coin.updatedAt) return;
			const justDeleted = priceUpdate.deletedAt && !coin.deletedAt;

			coin = {
				...coin,
				currentPrice: priceUpdate.currentPrice,
				marketCap: priceUpdate.marketCap,
				change24h: priceUpdate.change24h,
				volume24h: priceUpdate.volume24h,
				updatedAt: priceUpdate.updatedAt ?? coin.updatedAt,
				poolQuoteOnly: priceUpdate.poolQuoteOnly ?? coin.poolQuoteOnly,
				heldSupply: priceUpdate.heldSupply ?? coin.heldSupply,
				...(priceUpdate.deletedAt && { deletedAt: priceUpdate.deletedAt, isListed: false, isLocked: true, tradingUnlocksAt: null }),
				...(priceUpdate.poolCoinAmount !== undefined && {
					poolCoinAmount: priceUpdate.poolCoinAmount,
					poolCoinAmountExact: priceUpdate.poolCoinAmountExact
				}),
				...(priceUpdate.poolBaseCurrencyAmount !== undefined && {
					poolBaseCurrencyAmount: priceUpdate.poolBaseCurrencyAmount,
					poolBaseCurrencyAmountExact: priceUpdate.poolBaseCurrencyAmountExact
				})
			};
			if (justDeleted) {
				void Promise.all([loadUserHolding(), fetchPortfolioSummary()]);
			}
			if (document.visibilityState === 'visible') refreshCoin?.();
		}
	}

	async function handleTimeframeChange(timeframe: ChartTimeframe) {
		if (chartLoading || timeframe === selectedTimeframe) return;
		const symbol = coinSymbol;
		chartLoading = true;
		try {
			if (await loadCoinData({ timeframe })) {
				document.cookie = `chart_timeframe=${timeframe}; path=/; max-age=31536000; samesite=lax`;
			}
		} finally {
			if (symbol === coinSymbol) {
				chartLoading = false;
				refreshCoin?.();
			}
		}
	}

	async function loadOlderChartData() {
		const before = oldestTimestamp;
		if (isLoadingHistory || noMoreHistory || !before || chartLoading) return;
		const version = historyVersion;
		const url = `/api/coin/${encodeURIComponent(coinSymbol)}/chart-history?timeframe=${selectedTimeframe}&before=${before}`;
		isLoadingHistory = true;
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
			if (!response.ok) throw new Error('Failed to load older price history');
			const result = await response.json();
			if (version !== historyVersion) return;
			const candles: CoinCandle[] = result.candlestickData;
			const volume: CoinVolume[] = result.volumeData;
			noMoreHistory = candles.length === 0;
			if (noMoreHistory) return;
			chartData = [...candles, ...chartData];
			volumeData = [...volume, ...volumeData];
			oldestTimestamp = candles[0].time;
		} catch (error) {
			if (version === historyVersion) toast.error((error as Error).message);
		} finally {
			if (version === historyVersion) isLoadingHistory = false;
		}
	}

	function formatPrice(price: number): string {
		if (price >= 1e18) return `${(price / 1e18).toFixed(2)}Qi`;
		if (price >= 1e15) return `${(price / 1e15).toFixed(2)}Qa`;
		if (price >= 1e12) return `${(price / 1e12).toFixed(2)}T`;
		if (price >= 1e9) return `${(price / 1e9).toFixed(2)}B`;
		if (price >= 1e6) return `${(price / 1e6).toFixed(2)}M`;
		if (price >= 1e3) return `${(price / 1e3).toFixed(2)}K`;
		if (price < 0.000001) {
			return price.toFixed(8);
		} else if (price < 0.01) {
			return price.toFixed(6);
		} else if (price < 1) {
			return price.toFixed(4);
		} else {
			return price.toFixed(2);
		}
	}

	function formatMarketCap(value: number): string {
		const num = Number(value);
		if (isNaN(num)) return '$0.00';
		if (num >= 1e21) return `$${(num / 1e21).toFixed(2)}Sx`;
		if (num >= 1e18) return `$${(num / 1e18).toFixed(2)}Qi`;
		if (num >= 1e15) return `$${(num / 1e15).toFixed(2)}Qa`;
		if (num >= 1e12) return `$${(num / 1e12).toFixed(2)}T`;
		if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
		if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
		if (num >= 1e3) return `$${(num / 1e3).toFixed(2)}K`;
		return `$${num.toFixed(2)}`;
	}

	function formatSupply(value: number): string {
		const num = Number(value);
		if (isNaN(num)) return '0';
		if (num >= 1e21) return `${(num / 1e21).toFixed(2)}Sx`;
		if (num >= 1e18) return `${(num / 1e18).toFixed(2)}Qi`;
		if (num >= 1e15) return `${(num / 1e15).toFixed(2)}Qa`;
		if (num >= 1e12) return `${(num / 1e12).toFixed(2)}T`;
		if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
		if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
		if (num >= 1e3) return `${(num / 1e3).toFixed(2)}K`;
		return num.toLocaleString();
	}

	function formatCountdown(seconds: number): string {
		const mins = Math.floor(seconds / 60);
		const secs = seconds % 60;
		return `${mins}:${secs.toString().padStart(2, '0')}`;
	}

	let isCreator = $derived(coin && $USER_DATA && coin.creatorId === Number($USER_DATA.id));
	let isTradingLocked = $derived(
		Boolean(
			coin?.isLocked &&
				(!coin.tradingUnlocksAt || countdown !== 0)
		)
	);
	let canTrade = $derived(!isTradingLocked || isCreator);

	let positionValue = $derived.by(() => {
		if (!coin) return 0;
		if (!coin.isBotMarket) return userHolding * coin.currentPrice;
		const estimate = quoteSwap('SELL', parseTradeAmount(userHoldingExact) ?? 0n, {
			coins: parseTradeAmount(coin.poolCoinAmountExact ?? coin.poolCoinAmount) ?? 0n,
			cash: parseTradeAmount(coin.poolBaseCurrencyAmountExact ?? coin.poolBaseCurrencyAmount) ?? 0n
		});
		return estimate ? tradeAmountNumber(estimate.cashAmount) : 0;
	});
	let positionProfit = $derived(userCostBasis > 0 ? positionValue - userCostBasis : null);
	let positionProfitPercent = $derived(
		positionProfit !== null ? (positionProfit / userCostBasis) * 100 : null
	);
	let canBuy = $derived(!!$USER_DATA && !!coin?.isListed && canTrade);
	let canSell = $derived(canBuy && userHolding > 0);

	function handleShortcut(event: KeyboardEvent) {
		if (event.defaultPrevented || event.repeat) return;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (tradeOpen) return;

		const target = event.target as HTMLElement | null;
		if (
			target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="listbox"], [role="menu"]')
		) {
			return;
		}

		const key = event.key.toLowerCase();
		if (key === 'b' && canBuy) {
			event.preventDefault();
			openTrade('BUY');
		} else if (key === 's' && canSell) {
			event.preventDefault();
			openTrade('SELL');
		}
	}

</script>

<SEO
	title={coin
		? browser && !coin.poolQuoteOnly
			? `$${formatPrice(coin.currentPrice)} · *${coin.symbol} · ${coin.name} - Rugplay`
			: `${coin.name} (*${coin.symbol}) - Rugplay`
		: `Loading ${coinSymbol.toUpperCase()} - Rugplay`}
	description={coin
		? `Trade ${coin.name} (*${coin.symbol}) in the Rugplay simulation game. Pool quote: $${formatPrice(coin.currentPrice)} per token. ${coin.poolQuoteOnly ? 'No trades yet.' : `${coin.isBotMarket ? 'Holder value' : 'Market cap'}: ${formatMarketCap(coin.marketCap)}.`}`
		: `Virtual cryptocurrency trading page for ${coinSymbol.toUpperCase()} in the Rugplay simulation game.`}
	keywords={coin
		? `${coin.name} cryptocurrency game, *${coin.symbol} virtual trading, ${coin.symbol} price simulation, cryptocurrency trading game, virtual coin ${coin.symbol}`
		: `${coinSymbol} virtual cryptocurrency, crypto trading simulation, virtual coin trading`}
	image={coin?.icon ? getPublicUrl(coin.icon) : '/apple-touch-icon.png'}
	imageAlt={coin ? `${coin.name} (${coin.symbol}) logo` : `${coinSymbol} cryptocurrency logo`}
	twitterCard="summary"
/>

<svelte:window onkeydown={handleShortcut} />

<SignInConfirmDialog bind:open={shouldSignIn} />

{#if coin}
	<TradeModal
		bind:open={tradeOpen}
		bind:type={tradeType}
		switchable
		{coin}
		userHolding={userHoldingExact}
		onSuccess={handleTradeSuccess}
	/>
	{#if $USER_DATA?.isAdmin && !coin.deletedAt}
		<AdminCoinManageDialog
			bind:open={adminManageOpen}
			{coin}
			onSuccess={async () => { await loadCoinData(); }}
		/>
	{/if}
{/if}
<div class="container mx-auto max-w-7xl py-6 sm:px-6">
	{#if !coin}
		<div class="flex h-96 items-center justify-center">
			<div class="text-center">
				<div class="text-muted-foreground mb-4 text-xl">Coin not found</div>
				<Button onclick={() => goto('/')}>Go Home</Button>
			</div>
		</div>
	{:else}
		<!-- Header Section -->
		<header class="mb-8">
			<div class="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div class="flex items-center gap-3 sm:gap-4">
					<CoinIcon
						icon={coin.icon}
						symbol={coin.symbol}
						name={coin.name}
						size={12}
						class="border sm:size-16"
					/>
					<div class="min-w-0 flex-1">
						<h1 class="text-2xl font-bold sm:text-4xl">{coin.name}</h1>
						<div class="mt-1 flex flex-wrap items-center gap-2">
							<Badge variant="outline" class="text-sm sm:text-lg">*{coin.symbol}</Badge>
							{#if $isConnectedStore}
								<Badge
									variant="outline"
									class="animate-pulse border-green-500 text-xs text-green-500"
								>
									● LIVE
								</Badge>
							{/if}
							{#if isTradingLocked && !coin.deletedAt}
								<Badge variant="secondary" class="text-xs">
									🔒 LOCKED {countdown !== null ? formatCountdown(countdown) : ''}
								</Badge>
							{/if}
							{#if coin.deletedAt}
								<Badge variant="destructive">Deleted</Badge>
							{:else if !coin.isListed}
								<Badge variant="destructive">Delisted</Badge>
							{/if}
							<Button
								variant="outline"
								size="sm"
								class="h-7 gap-1.5 px-2 text-xs"
								aria-pressed={watched}
								disabled={watchBusy}
								onclick={toggleWatch}
							>
								<HugeiconsIcon
									icon={StarIcon}
									class="h-3.5 w-3.5 {watched ? 'fill-yellow-400 text-yellow-500' : ''}"
								/>
								{watched ? 'Watching' : 'Watch'}
							</Button>
							{#if $USER_DATA?.isAdmin && !coin.deletedAt}
								<Button
									variant="outline"
									size="sm"
									class="h-7 px-2 text-xs"
									onclick={() => (adminManageOpen = true)}
								>
									Manage
								</Button>
							{/if}
						</div>
					</div>
				</div>
				<div class="flex flex-col items-start gap-2 sm:items-end sm:text-right">
					{#if coin.deletedAt}
						<p class="text-xl font-semibold">Market closed</p>
					{:else if coin.poolQuoteOnly}
						<p class="text-2xl font-bold sm:text-3xl">Untraded</p>
						<p class="text-muted-foreground text-sm">Starting pool quote: ${formatPrice(coin.currentPrice)} per token</p>
					{:else}
						{#if coin.isBotMarket}
							<p class="text-muted-foreground text-xs">Pool quote per token</p>
						{/if}
						<p class="text-2xl font-bold sm:text-3xl">${formatPrice(coin.currentPrice)}</p>
						<div class="flex items-center gap-2">
							{#if coin.change24h >= 0}
								<HugeiconsIcon icon={TradeUpIcon} class="h-4 w-4 text-green-500" />
							{:else}
								<HugeiconsIcon icon={TradeDownIcon} class="h-4 w-4 text-red-500" />
							{/if}
							<Badge variant={coin.change24h >= 0 ? 'success' : 'destructive'} class="text-sm">
								{coin.change24h >= 0 ? '+' : ''}{Number(coin.change24h).toFixed(2)}%
							</Badge>
						</div>
					{/if}
				</div>
			</div>

			<!-- Creator Info -->
			{#if coin.creatorName}
				<div class="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
					<span>Created by</span>

					<HoverCard.Root>
						<HoverCard.Trigger
							class="flex min-w-0 max-w-[200px] cursor-pointer items-center gap-1 rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-8 sm:max-w-[250px]"
							onclick={() => goto(`/user/${coin.creatorUsername}`)}
						>
							<Avatar.Root class="h-4 w-4 flex-shrink-0">
								<Avatar.Image src={getPublicUrl(coin.creatorImage)} alt={coin.creatorName} />
								<Avatar.Fallback>{coin.creatorName.charAt(0)}</Avatar.Fallback>
							</Avatar.Root>
							<span class="block truncate font-medium"
							><UserName name={coin.creatorName} nameColor={coin.creatorNameColor} /> (@{coin.creatorUsername})</span
							>
						</HoverCard.Trigger>
						<HoverCard.Content class="w-80" side="bottom" sideOffset={3}>
							<UserProfilePreview userId={coin.creatorId} />
						</HoverCard.Content>
					</HoverCard.Root>
				</div>
			{/if}
			{#if coin.deletedAt}
				<p class="bg-muted mt-4 rounded-lg p-3 text-sm">This market was deleted. Holders were paid from the remaining cash reserve and notified.</p>
			{/if}
		</header>

		<div class="grid grid-cols-1 gap-6">
			<div class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Coin overview">
				{#each [
					{ label: coin.isBotMarket ? 'Holder value' : 'Market cap', value: formatMarketCap(coin.marketCap), detail: coin.isBotMarket ? 'Estimated sales after fees' : '', icon: MoneyBag02Icon },
					{ label: 'Volume · 24h', value: formatMarketCap(coin.volume24h), detail: 'Cash traded', icon: Analytics01Icon },
					{ label: 'Circulating supply', value: formatSupply(coin.circulatingSupply), detail: `of ${formatSupply(coin.initialSupply)} total, including pool tokens`, icon: Coins01Icon },
					{ label: 'Price change · 24h', value: coin.poolQuoteOnly ? '—' : `${coin.change24h >= 0 ? '+' : ''}${Number(coin.change24h).toFixed(2)}%`, detail: coin.poolQuoteOnly ? 'No trades yet' : '', icon: coin.change24h >= 0 ? TradeUpIcon : TradeDownIcon }
				] as metric (metric.label)}
					<Card.Root class="gap-1.5 py-4">
						<Card.Content class="px-4">
							<p class="text-muted-foreground flex items-center gap-1.5 text-xs font-medium"><HugeiconsIcon icon={metric.icon} class="size-4 shrink-0" />{metric.label}</p>
							<p class="mt-1 break-words font-mono text-lg font-semibold">{metric.value}</p>
							{#if metric.detail}<p class="text-muted-foreground text-xs">{metric.detail}</p>{/if}
						</Card.Content>
					</Card.Root>
				{/each}
			</div>
			<!-- Price Chart with Trading Actions -->
			<div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
				<div class="min-w-0 space-y-4 lg:col-span-2">
					{#key coinSymbol}
						<CoinChart symbol={coin.symbol} candles={coin.poolQuoteOnly ? [] : chartData} volume={volumeData}
							timeframe={selectedTimeframe} loading={chartLoading} loadingOlder={isLoadingHistory}
							canLoadOlder={!!oldestTimestamp && !noMoreHistory} connected={$isConnectedStore}
							onTimeframe={handleTimeframeChange} onLoadOlder={loadOlderChartData} />
					{/key}
					<Card.Root class="gap-3">
						<Card.Header><Card.Title class="flex items-center gap-2"><Info class="text-primary size-5" /> Market details</Card.Title></Card.Header>
						<Card.Content>
							<dl class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
								<div><dt class="text-muted-foreground flex items-center gap-1 text-xs"><Calendar class="size-3.5" /> Launched</dt><dd class="mt-1 font-medium">{new Date(coin.createdAt).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })}</dd></div>
								<div><dt class="text-muted-foreground text-xs">Last recorded price</dt><dd class="mt-1 font-medium">{coin.latestPriceAt ? new Date(coin.latestPriceAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC' : '—'}</dd></div>
								<div><dt class="text-muted-foreground flex items-center gap-1 text-xs"><Layers3 class="size-3.5" /> Supply in pool</dt><dd class="mt-1 font-mono font-medium">{coin.circulatingSupply > 0 ? `${(100 * coin.poolCoinAmount / coin.circulatingSupply).toFixed(1)}%` : '—'}</dd></div>
								<div><dt class="text-muted-foreground flex items-center gap-1 text-xs"><Coins class="size-3.5" /> Swap fee</dt><dd class="mt-1 font-mono font-medium">{Number((100 * SWAP_FEE_RATE).toFixed(2))}%</dd></div>
							</dl>
						</Card.Content>
					</Card.Root>
				</div>

				<!-- Right side - Trading Actions + Liquidity Pool + Top Holders (1/3 width) -->
				<div class="space-y-6 lg:col-span-1">
					<!-- Trading Actions -->
					<Card.Root class={userHolding > 0 || isTradingLocked ? '' : 'hidden lg:flex'}>
						<Card.Header>
							<Card.Title>Trade {coin.symbol}</Card.Title>
							{#if userHolding > 0}
								<p class="text-muted-foreground text-sm">
									You own: {formatSupply(userHolding)}
									{coin.symbol}
								</p>
								<div class="bg-muted/50 mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg p-3 text-sm">
									<span class="text-muted-foreground">{coin.isBotMarket ? 'Est. sale proceeds' : 'Value'}</span>
									<span class="text-right font-mono font-medium">
										{formatMarketCap(positionValue)}
									</span>
									{#if positionProfit !== null && positionProfitPercent !== null}
										<span class="text-muted-foreground">Avg buy</span>
										<span class="text-right font-mono">
											${formatPrice(userCostBasis / userHolding)}
										</span>
										<span class="text-muted-foreground">P&L</span>
										<span
											class="text-right font-mono font-medium {positionProfit >= 0
												? 'text-success'
												: 'text-red-500'}"
										>
											{positionProfit >= 0 ? '+' : '-'}{formatMarketCap(Math.abs(positionProfit))}
											({positionProfit >= 0 ? '+' : ''}{positionProfitPercent.toFixed(2)}%)
										</span>
									{/if}
								</div>
							{/if}
							{#if isTradingLocked}
								<p class="text-muted-foreground text-sm">
									{#if isCreator}
										🔒 Creator-only period: {countdown !== null ? formatCountdown(countdown) : ''} remaining
									{:else}
										🔒 Trading unlocks in: {countdown !== null ? formatCountdown(countdown) : ''}
									{/if}
								</p>
							{/if}
						</Card.Header>
						<Card.Content class="hidden lg:block">
							{#if $USER_DATA}
								<div class="space-y-3">
									<Button
										class="relative w-full"
										variant="default"
										size="lg"
										onclick={() => openTrade('BUY')}
										disabled={!canBuy}
									>
										<HugeiconsIcon icon={TradeUpIcon} class="h-4 w-4" />
										Buy {coin.symbol}
										<Kbd class="absolute right-3 hidden border-current/30 opacity-70 lg:inline-flex">B</Kbd>
									</Button>
									<Button
										class="relative w-full"
										variant="outline"
										size="lg"
										onclick={() => openTrade('SELL')}
										disabled={!canSell}
									>
										<HugeiconsIcon icon={TradeDownIcon} class="h-4 w-4" />
										Sell {coin.symbol}
										<Kbd class="absolute right-3 hidden border-current/30 opacity-70 lg:inline-flex">S</Kbd>
									</Button>
								</div>
							{:else}
								<div class="py-4 text-center">
									<p class="text-muted-foreground mb-3 text-sm">Sign in to start trading</p>
									<Button onclick={() => (shouldSignIn = true)}>Sign In</Button>
								</div>
							{/if}
						</Card.Content>
					</Card.Root>
					<Card.Root class="gap-3">
						<Card.Header><Card.Title>Liquidity pool</Card.Title></Card.Header>
						<Card.Content class="space-y-3 text-sm">
							<dl class="space-y-2">
								<div class="flex justify-between gap-2"><dt class="text-muted-foreground">Cash reserve</dt><dd class="font-mono">{formatMarketCap(coin.poolBaseCurrencyAmount)}</dd></div>
								<div class="flex justify-between gap-2"><dt class="text-muted-foreground">Tokens in pool</dt><dd class="font-mono">{formatSupply(coin.poolCoinAmount)}</dd></div>
								<div class="flex justify-between gap-2"><dt class="text-muted-foreground">Tokens held by players and bots</dt><dd class="font-mono">{formatSupply(coin.heldSupply ?? 0)}</dd></div>
							</dl>
							<p class="text-muted-foreground text-xs">Cash in the pool funds sales. <a href="/info" class="text-primary underline">How quotes work</a></p>
						</Card.Content>
					</Card.Root>
					<!-- Top Holders -->
					<TopHolders coinSymbol={coin.symbol} refreshKey={holdersRefreshKey} />
				</div>
			</div>

			<!-- Comments Section -->
			<CommentSection {coinSymbol} />
		</div>

		<div
			class="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky bottom-0 z-20 -mx-4 mt-6 border-t px-4 pb-3 pt-3 backdrop-blur max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] sm:-mx-10 sm:px-10 md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden [:root[data-typing]_&]:max-md:hidden"
		>
			{#if $USER_DATA && userHolding > 0}
				<div class="text-muted-foreground mb-2 flex items-center justify-between gap-3 text-xs">
					<span class="truncate">
						You own
						<span class="text-foreground font-mono font-medium">{formatSupply(userHolding)}</span>
						· {formatMarketCap(positionValue)}
					</span>
					{#if positionProfit !== null && positionProfitPercent !== null}
						<span
							class="shrink-0 font-mono font-medium {positionProfit >= 0
								? 'text-success'
								: 'text-red-500'}"
						>
							P&L {positionProfit >= 0 ? '+' : ''}{positionProfitPercent.toFixed(2)}%
						</span>
					{/if}
				</div>
			{/if}
			<div class="flex items-center gap-2">
				<div class="min-w-0 flex-1">
					<p class="truncate font-mono text-base font-bold leading-tight">
						{coin.poolQuoteOnly ? 'Untraded' : `$${formatPrice(coin.currentPrice)}`}
					</p>
					<p
						class="truncate text-xs font-medium leading-tight {coin.change24h >= 0
							? 'text-success'
							: 'text-red-500'}"
					>
						{coin.poolQuoteOnly ? `Pool quote: $${formatPrice(coin.currentPrice)}` : `${coin.change24h >= 0 ? '+' : ''}${Number(coin.change24h).toFixed(2)}% · 24h`}
					</p>
				</div>
				{#if $USER_DATA}
					<Button
						variant="outline"
						size="lg"
						class="h-11 px-5"
						disabled={!canSell}
						onclick={() => openTrade('SELL')}
					>
						<HugeiconsIcon icon={TradeDownIcon} class="h-4 w-4" />
						Sell
					</Button>
					<Button
						size="lg"
						class="h-11 px-6"
						disabled={!canBuy}
						onclick={() => openTrade('BUY')}
					>
						<HugeiconsIcon icon={TradeUpIcon} class="h-4 w-4" />
						Buy
					</Button>
				{:else}
					<Button size="lg" class="h-11" onclick={() => (shouldSignIn = true)}>
						Sign in to trade
					</Button>
				{/if}
			</div>
			{#if isTradingLocked && !isCreator}
				<p class="text-muted-foreground mt-2 text-xs">
					🔒 Trading unlocks in {countdown !== null ? formatCountdown(countdown) : ''}
				</p>
			{/if}
		</div>
	{/if}
</div>
