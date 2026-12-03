<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Avatar from '$lib/components/ui/avatar';
	import { ScrollArea } from '$lib/components/ui/scroll-area/index.js';
	import { Badge } from '$lib/components/ui/badge';
	import { Bot, RefreshCw } from 'lucide-svelte';
	import { untrack } from 'svelte';
	import { holdersUpdateStore, snapshotRevision } from '$lib/stores/websocket';
	import { coalescedRefresh } from '$lib/utils/coalesced-refresh';
	import { Button } from '$lib/components/ui/button';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { UserGroupIcon } from '@hugeicons/core-free-icons';
	import { goto } from '$app/navigation';
	import { getPublicUrl, formatQuantity, formatValue } from '$lib/utils';
	import DataTable from './DataTable.svelte';
	import HoldersSkeleton from './skeletons/HoldersSkeleton.svelte';

	interface Holder {
		rank: number;
		userId: number;
		username: string;
		name: string;
		image: string | null;
		isBot: boolean;
		quantity: number;
		percentage: number;
		liquidationValue: number;
	}

	interface HoldersData {
		coinSymbol: string;
		totalHolders: number;
		botHolders: number;
		circulatingSupply: number;
		poolInfo: {
			coinAmount: number;
			baseCurrencyAmount: number;
			currentPrice: number;
		};
		holders: Holder[];
	}

	let { coinSymbol, refreshKey = 0 } = $props<{ coinSymbol: string; refreshKey?: number }>();

	let loading = $state(true);
	let holdersData = $state<HoldersData | null>(null);
	let modalOpen = $state(false);
	let actor = $state<'all' | 'player' | 'bot'>('all');
	let visibleCount = $derived(holdersData ? actor === 'bot' ? holdersData.botHolders : actor === 'player' ? holdersData.totalHolders - holdersData.botHolders : holdersData.totalHolders : 0);
	let refresh: ReturnType<typeof coalescedRefresh> | undefined;

	async function fetchHolders(symbol: string, actor: string, signal: AbortSignal) {
		try {
			const response = await fetch(`/api/coin/${encodeURIComponent(symbol)}/holders?limit=50&actor=${actor}`, {
				signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), cache: 'no-store'
			});

			if (!response.ok) {
				if (response.status === 404) {
					return;
				}
				throw new Error('Failed to fetch holders');
			}

			const result = await response.json();
			if (!signal.aborted && symbol === coinSymbol) holdersData = result;
		} catch (e) {
			if (signal.aborted) return;
			console.error('Failed to fetch holders:', e);
		} finally {
			if (!signal.aborted && symbol === coinSymbol) loading = false;
		}
	}

	$effect(() => {
		const symbol = coinSymbol;
		const filter = actor;
		if (!symbol) return;
		loading = true;
		holdersData = null;
		const controller = new AbortController();
		const task = coalescedRefresh(() => fetchHolders(symbol, filter, controller.signal), 300);
		refresh = task;
		const unsubscribe = holdersUpdateStore.subscribe((update) => {
			if (update?.coinSymbol === symbol) task.request();
		});
		const resync = snapshotRevision.subscribe(() => {
			if (document.visibilityState === 'visible') task.request();
		});
		task.request();
		return () => {
			unsubscribe();
			resync();
			task.stop();
			controller.abort();
		};
	});

	$effect(() => {
		refreshKey;
		untrack(() => refresh?.request());
	});

	let holdersColumns = $derived([
		{
			key: 'rank',
			label: 'Rank',
			class: 'w-[10%] min-w-[60px]',
			render: (value: any) => `#${value}`
		},
		{
			key: 'user',
			label: 'User',
			class: 'w-[35%] min-w-[150px]',
			render: (value: any, row: any) => ({
				component: 'user',
				image: row.image,
				name: `${row.name || 'Anonymous'}${row.isBot ? ' · Bot' : ''}`,
				username: row.username
			})
		},
		{
			key: 'quantity',
			label: 'Quantity',
			class: 'w-[20%] min-w-[100px] font-mono',
			sortable: false,
			render: (value: any) => formatQuantity(value)
		},
		{
			key: 'percentage',
			label: '%',
			class: 'w-[12%] min-w-[70px]',
			sortable: false,
			render: (value: any) => ({
				component: 'badge',
				variant: 'secondary',
				text: `${value.toFixed(1)}%`
			})
		},
		{
			key: 'liquidationValue',
			label: 'Est. sale',
			class: 'w-[23%] min-w-[90px] font-mono font-medium',
			sortable: true,
			defaultSort: 'desc' as const,
			render: (value: any) => formatValue(value)
		}
	]);
</script>

<Card.Root class="gap-3">
	<Card.Header>
		<div class="flex items-center justify-between gap-2">
			<Card.Title>Top holders</Card.Title>
			{#if visibleCount}
				<Button variant="ghost" size="sm" onclick={() => (modalOpen = true)}>View all ({visibleCount})</Button>
			{/if}
		</div>
		<div class="flex items-center gap-2">
			<select class="bg-background rounded-md border px-2 py-1 text-xs" aria-label="Filter holders" bind:value={actor}>
				<option value="all">All holders</option>
				<option value="player">Players</option>
				<option value="bot">Bots</option>
			</select>
			{#if holdersData}<span class="text-muted-foreground text-xs">{holdersData.botHolders} bot holders</span>{/if}
		</div>
	</Card.Header>
	<Card.Content class="relative">
		{#if loading}
            <HoldersSkeleton />
		{:else if !holdersData}
			<p class="text-muted-foreground py-2 text-center text-sm">Holder data unavailable</p>
			<Button size="sm" variant="ghost" onclick={() => refresh?.request()}><RefreshCw class="size-4" /> Retry</Button>
		{:else if holdersData.holders.length === 0}
			<div class="py-4 text-center">
				<HugeiconsIcon icon={UserGroupIcon} class="text-muted-foreground mx-auto mb-2 h-8 w-8" />
				<p class="text-muted-foreground text-sm">{actor === 'bot' ? 'No bots hold this coin yet.' : actor === 'player' ? 'No players hold this coin yet.' : 'No one currently holds this coin.'}</p>
				{#if holdersData.poolInfo.coinAmount > 0 && holdersData.poolInfo.baseCurrencyAmount > 0}
					<p class="text-muted-foreground mt-1 text-xs">The liquidity pool has tokens available to buy.</p>
				{/if}
			</div>
		{:else}
			<div class="space-y-3">
				{#each holdersData.holders.slice(0, 3) as holder}
					<div class="flex items-center gap-2">
						<a href={`/user/${encodeURIComponent(holder.username)}`} data-user-preview={holder.userId}
							class="flex min-w-0 flex-1 items-center gap-3 hover:underline"
						>
							<Avatar.Root class="h-8 w-8 flex-shrink-0">
								<Avatar.Image
									src={getPublicUrl(holder.image)}
									alt={holder.name || holder.username}
								/>
								<Avatar.Fallback class="text-xs">
									{(holder.name || holder.username).charAt(0)}
								</Avatar.Fallback>
							</Avatar.Root>
							<div class="min-w-0 flex-1">
								<div class="flex items-center gap-1.5">
									<p class="truncate text-sm font-medium">{holder.name || 'Anonymous'}</p>
									{#if holder.isBot}<Badge variant="outline" class="shrink-0 text-[10px]"><Bot class="size-3" /> Bot</Badge>{/if}
								</div>
								<p class="text-muted-foreground truncate text-xs">
									@{holder.username}
								</p>
							</div>
						</a>

						<div class="flex flex-shrink-0 items-center gap-1.5 text-right">
							<div class="hidden sm:block">
								<Badge variant="secondary" class="text-xs">
									{holder.percentage.toFixed(1)}%
								</Badge>
							</div>
							<div class="flex flex-col items-end gap-0.5">
								<p class="text-muted-foreground font-mono text-xs">
									{formatQuantity(holder.quantity)}
								</p>
								<p class="text-muted-foreground/80 font-mono text-xs font-medium">
									{formatValue(holder.liquidationValue)}
								</p>
							</div>
						</div>
					</div>
				{/each}
			</div>
		{/if}

	</Card.Content>
</Card.Root>

<Dialog.Root bind:open={modalOpen}>
	<Dialog.Content
		class="flex max-h-[90vh] w-full max-w-[calc(100%-2rem)] flex-col sm:max-w-[800px] md:max-w-2xl"
	>
		<Dialog.Header class="flex-shrink-0">
			<Dialog.Title class="flex items-center gap-2">
				<HugeiconsIcon icon={UserGroupIcon} class="h-5 w-5" />
				Top Holders (*{holdersData?.coinSymbol})
			</Dialog.Title>
			<Dialog.Description>Top 50 {actor === 'bot' ? 'bots' : actor === 'player' ? 'players' : 'holders'} by quantity.</Dialog.Description>
		</Dialog.Header>

		<div class="min-h-0 flex-1">
			{#if holdersData && holdersData.holders.length > 0}
				<ScrollArea class="h-[min(60vh,600px)] rounded-md border">
					<div class="bg-card p-2">
						<DataTable
							columns={holdersColumns}
							data={holdersData.holders}
							onRowClick={(holder) => goto(`/user/${holder.username}`)}
							enableUserPreview={true}
							emptyTitle="No holders found"
							emptyDescription="This coin doesn't have any holders yet."
						/>
					</div>
				</ScrollArea>
			{:else}
				<div class="flex h-full items-center justify-center py-12 text-center">
					<div>
						<HugeiconsIcon icon={UserGroupIcon} class="text-muted-foreground mx-auto mb-4 h-12 w-12" />
						<h3 class="mb-2 text-lg font-semibold">No holders found</h3>
						<p class="text-muted-foreground">This coin doesn't have any holders yet.</p>
					</div>
				</div>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
