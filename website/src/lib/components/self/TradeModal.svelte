<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Badge } from '$lib/components/ui/badge';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { TradeUpIcon, TradeDownIcon, Loading03Icon, Coins01Icon, Dollar02Icon } from '@hugeicons/core-free-icons';
	import { PORTFOLIO_SUMMARY } from '$lib/stores/portfolio-data';
	import { toast } from 'svelte-sonner';
	import { haptic } from '$lib/stores/haptics';
	import { SWAP_FEE_RATE } from '$lib/data/constants';
	import { formatChange } from '$lib/utils';
	import {
		coinsForSellProceeds,
		formatTradeAmount,
		MAX_TRADE_UNITS,
		parseTradeAmount,
		quoteSwap
	} from '$lib/utils/swap';

	let {
		open = $bindable(false),
		type = $bindable(),
		coin,
		userHolding = 0,
		switchable = false,
		onSuccess
	} = $props<{
		open?: boolean;
		type: 'BUY' | 'SELL';
		coin: {
			symbol: string;
			currentPrice: number;
			poolCoinAmount: number;
			poolBaseCurrencyAmount: number;
			poolCoinAmountExact?: string;
			poolBaseCurrencyAmountExact?: string;
		};
		userHolding?: number | string;
		switchable?: boolean;
		onSuccess?: () => void;
	}>();

	function switchType(next: 'BUY' | 'SELL') {
		if (next === type || loading) return;
		if (next === 'SELL' && holding === 0n) return;
		haptic.trigger('selection');
		amount = '';
		type = next;
	}

	let amount = $state('');
	let loading = $state(false);
	const SELL_MODE_KEY = 'rugplay:sell-by-dollar';

	function preferredSellByDollar(): boolean {
		try {
			return localStorage.getItem(SELL_MODE_KEY) === '1';
		} catch {
			return false;
		}
	}

	let sellByDollar = $state(false);

	let pool = $derived({
		coins: parseTradeAmount(coin.poolCoinAmountExact ?? coin.poolCoinAmount) ?? 0n,
		cash: parseTradeAmount(coin.poolBaseCurrencyAmountExact ?? coin.poolBaseCurrencyAmount) ?? 0n
	});
	let spotPrice = $derived(pool.coins > 0n && pool.cash > 0n ? Number(pool.cash) / Number(pool.coins) : coin.currentPrice);
	let displayedPrice = $derived(spotPrice > 0 && spotPrice < 1e-8
		? spotPrice.toExponential(3)
		: spotPrice.toLocaleString(undefined, { maximumFractionDigits: 8 }));
	let holding = $derived(parseTradeAmount(userHolding) ?? 0n);
	let userBalance = $derived(parseTradeAmount(
		$PORTFOLIO_SUMMARY?.baseCurrencyBalanceExact ?? $PORTFOLIO_SUMMARY?.baseCurrencyBalance ?? 0
	) ?? 0n);
	let requested = $derived(parseTradeAmount(amount) ?? 0n);
	let maxSellable = $derived(holding + pool.coins <= MAX_TRADE_UNITS ? holding : MAX_TRADE_UNITS - pool.coins);
	let maxProceeds = $derived(quoteSwap('SELL', maxSellable, pool)?.cashAmount ?? 0n);
	let maxRequest = $derived(type === 'BUY' ? userBalance : sellByDollar ? maxProceeds : maxSellable);
	let tradeAmount = $derived.by(() => {
		if (type === 'BUY' || !sellByDollar) return requested;
		if (requested > 0n && requested === maxProceeds) return maxSellable;
		return coinsForSellProceeds(requested, pool) ?? 0n;
	});
	let estimate = $derived(requested <= maxRequest ? quoteSwap(type, tradeAmount, pool) : null);
	let canTrade = $derived(estimate !== null && !loading);
	let priceImpact = $derived(estimate?.priceImpact ?? 0);
	let displayedImpact = $derived(priceImpact >= 1e12
		? `+${priceImpact.toExponential(2)}%`
		: formatChange(priceImpact));
	let priceImpactSeverity = $derived(
		Math.abs(priceImpact) >= 15 ? 'high' : Math.abs(priceImpact) >= 5 ? 'medium' : 'low'
	);

	const QUICK_AMOUNTS = [
		{ label: '25%', percent: 25n },
		{ label: '50%', percent: 50n },
		{ label: '75%', percent: 75n },
		{ label: 'Max', percent: 100n }
	];

	$effect(() => {
		if (!open) {
			amount = '';
		} else if (type === 'SELL') {
			sellByDollar = preferredSellByDollar();
		}
	});

	function handleClose() {
		open = false;
		amount = '';
		loading = false;
	}

	async function handleTrade() {
		if (!canTrade) return;

		loading = true;
		try {
			const response = await fetch(`/api/coin/${coin.symbol}/trade`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					type,
					amount: formatTradeAmount(tradeAmount)
				})
			});

			const result = await response.json();

			if (!response.ok) {
				throw new Error(result.message || result.error || 'Trade failed');
			}

			haptic.trigger('success');
			toast.success(`${type === 'BUY' ? 'Bought' : 'Sold'} successfully!`, {
				description:
					type === 'BUY'
						? `Purchased ${result.coinAmountExact ?? result.coinsBought} ${coin.symbol} for $${result.cashAmountExact ?? result.totalCost}`
						: `Sold ${result.coinAmountExact ?? result.coinsSold} ${coin.symbol} for $${result.cashAmountExact ?? result.totalReceived}`
			});

			onSuccess?.();
			handleClose();
		} catch (e) {
			haptic.trigger('error');
			toast.error('Trade failed', {
				description: (e as Error).message
			});
		} finally {
			loading = false;
		}
	}

	function setQuickAmount(percent: bigint) {
		haptic.trigger('selection');
		const quantity = (type === 'BUY' ? userBalance : maxSellable) * percent / 100n;
		const quickAmount = type === 'SELL' && sellByDollar
			? quoteSwap('SELL', quantity, pool)?.cashAmount ?? 0n
			: quantity;
		amount = quickAmount > 0n ? formatTradeAmount(quickAmount) : '';
	}

	function toggleSellMode() {
		haptic.trigger('selection');
		sellByDollar = !sellByDollar;
		amount = '';
		try {
			localStorage.setItem(SELL_MODE_KEY, sellByDollar ? '1' : '0');
		} catch {
		}
	}

	function handleAmountKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.isComposing) {
			event.preventDefault();
			handleTrade();
		}
	}

	function preventKeyboardOnTouch(event: Event) {
		if (window.matchMedia('(pointer: coarse)').matches) event.preventDefault();
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md" onOpenAutoFocus={preventKeyboardOnTouch}>
		<Dialog.Header>
			<Dialog.Title class="flex items-center gap-2">
				{#if type === 'BUY'}
					<HugeiconsIcon icon={TradeUpIcon} class="h-5 w-5 text-green-500" />
					Buy {coin.symbol}
				{:else}
					<HugeiconsIcon icon={TradeDownIcon} class="h-5 w-5 text-red-500" />
					Sell {coin.symbol}
				{/if}
			</Dialog.Title>
			<Dialog.Description>
				Current price: ${displayedPrice} per {coin.symbol}
			</Dialog.Description>
		</Dialog.Header>

		<div class="space-y-4">
			{#if switchable}
				<div role="tablist" aria-label="Trade side" class="bg-muted grid grid-cols-2 gap-1 rounded-lg p-1">
					<button
						type="button"
						role="tab"
						aria-selected={type === 'BUY'}
						class="rounded-md py-2 text-sm font-semibold transition-colors {type === 'BUY'
							? 'bg-background text-success shadow-sm'
							: 'text-muted-foreground'}"
						onclick={() => switchType('BUY')}
					>
						Buy
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={type === 'SELL'}
						disabled={holding === 0n}
						class="rounded-md py-2 text-sm font-semibold transition-colors disabled:opacity-40 {type ===
						'SELL'
							? 'bg-background text-red-500 shadow-sm'
							: 'text-muted-foreground'}"
						onclick={() => switchType('SELL')}
					>
						Sell
					</button>
				</div>
			{/if}

			<!-- Amount Input -->
			<div class="space-y-2">
				<Label for="amount">
					{type === 'BUY' ? 'Amount to spend ($)' : (sellByDollar ? 'Target proceeds ($)' : `Amount (${coin.symbol})`)}
				</Label>
				<div class="flex gap-2">
					<Input
						id="amount"
						type="text"
						inputmode="decimal"
						bind:value={amount}
						placeholder="0.00"
						class="flex-1"
						onkeydown={handleAmountKeydown}
					/>
					{#if type === 'SELL'}
						<Button variant="outline" size="icon" class="h-9 w-9 shrink-0" aria-label={sellByDollar ? 'Sell by token amount' : 'Sell by dollar amount'} onclick={toggleSellMode}>
							{#key sellByDollar}
								<HugeiconsIcon icon={sellByDollar ? Dollar02Icon : Coins01Icon} class="h-4 w-4" />
							{/key}
						</Button>
					{/if}
				</div>
				<div class="grid grid-cols-4 gap-2">
					{#each QUICK_AMOUNTS as quick (quick.label)}
						<Button
							variant="outline"
							size="sm"
							class="h-10 text-sm sm:h-7 sm:text-xs"
							disabled={loading}
							onclick={() => setQuickAmount(quick.percent)}
						>
							{quick.label}
						</Button>
					{/each}
				</div>
				{#if type === 'SELL'}
					<p class="text-muted-foreground text-xs">
						Available: {formatTradeAmount(holding)}
						{coin.symbol}
						{#if sellByDollar}
							<br />Max proceeds: ${formatTradeAmount(maxProceeds)}
						{:else if maxSellable < holding}
							<br />Max per trade: {formatTradeAmount(maxSellable)} {coin.symbol}
						{/if}
					</p>
				{:else if $PORTFOLIO_SUMMARY}
					<p class="text-muted-foreground text-xs">
						Balance: ${formatTradeAmount(userBalance)}
					</p>
				{/if}
			</div>

			<!-- Estimated Cost/Return with explicit fees -->
			{#if estimate}
				<div class="bg-muted/50 rounded-lg p-3">
					<div class="flex items-center justify-between gap-2">
						<span class="text-sm font-medium">
							{type === 'BUY' ? `${coin.symbol} you'll get:` : (sellByDollar ? `${coin.symbol} to sell:` : "You'll receive:")}
						</span>
						<span class="text-right font-bold break-all">
							{#if type === 'BUY' || sellByDollar}
								~{formatTradeAmount(estimate.coinAmount)} {coin.symbol}
							{:else}
								~${formatTradeAmount(estimate.cashAmount)}
							{/if}
						</span>
					</div>
					{#if type === 'SELL' && sellByDollar}
						<div class="text-muted-foreground mt-1 flex justify-between gap-2 text-xs">
							<span>Estimated proceeds</span>
							<span class="text-right break-all">${formatTradeAmount(estimate.cashAmount)}</span>
						</div>
					{/if}
					<div class="mt-1 flex items-center justify-between gap-2">
						<span class="text-muted-foreground text-xs">
							Trading fee ({(SWAP_FEE_RATE * 100).toFixed(1)}%)
						</span>
						<span class="text-muted-foreground text-right text-xs break-all">
							${formatTradeAmount(estimate.fee)}
						</span>
					</div>
					<div class="mt-1 flex items-center justify-between">
						<span class="text-muted-foreground text-xs">Price impact</span>
						<span
							class="text-xs {priceImpactSeverity === 'high'
								? 'font-semibold text-red-500'
								: priceImpactSeverity === 'medium'
									? 'font-medium text-amber-500'
									: 'text-muted-foreground'}"
						>
							{displayedImpact}
						</span>
					</div>
					<p class="text-muted-foreground mt-1 text-xs">
						The estimate includes fees. Price impact is the expected change in the pool price.
					</p>
				</div>
			{/if}

			{#if amount.trim() && !estimate}
				<Badge variant="destructive" class="text-xs">
					{#if requested === 0n}
						Enter an amount in the supported range
					{:else if requested > maxRequest}
						{type === 'BUY' ? 'Insufficient funds' : sellByDollar ? 'Above max proceeds' : 'Above max sellable amount'}
					{:else}
						Amount is too small or exceeds the pool’s trading range
					{/if}
				</Badge>
			{/if}
		</div>

		<Dialog.Footer class="flex gap-2">
			<Button variant="outline" class="max-sm:h-11" onclick={handleClose} disabled={loading}>
				Cancel
			</Button>
			<Button
				class="max-sm:h-11 max-sm:text-base"
				onclick={handleTrade}
				disabled={!canTrade}
				variant={type === 'BUY' ? 'default' : 'destructive'}
			>
				{#if loading}
					<HugeiconsIcon icon={Loading03Icon} class="h-4 w-4 animate-spin" />
					Processing...
				{:else}
					{type === 'BUY' ? 'Buy' : 'Sell'} {coin.symbol}
				{/if}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
