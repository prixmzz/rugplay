<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Bot, ChevronLeft, ChevronRight, Crown, Medal, RefreshCw, Search, Trophy, Wallet, X } from 'lucide-svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Avatar from '$lib/components/ui/avatar';
	import * as Card from '$lib/components/ui/card';
	import SEO from '$lib/components/self/SEO.svelte';
	import UserName from '$lib/components/self/UserName.svelte';
	import PullToRefresh from '$lib/components/self/PullToRefresh.svelte';
	import { formatValue, getPublicUrl } from '$lib/utils';

	const boards = [
		{ id: 'paperMillionaires', label: 'Portfolio', metric: 'totalPortfolioValue', unit: 'Portfolio value', Icon: Trophy, description: 'Cash plus the current value of each player’s holdings.' },
		{ id: 'cashKings', label: 'Cash', metric: 'baseCurrencyBalance', unit: 'Cash balance', Icon: Wallet, description: 'Spendable dollars in each trading wallet.' },
		{ id: 'topRugpullers', label: 'Net selling', metric: 'totalExtracted', unit: 'Net sales · 24h', Icon: ArrowLeftRight, description: 'Dollars received from sales minus dollars spent on buys in the last 24 hours.' },
		{ id: 'biggestLosers', label: 'Trading losses', metric: 'totalLoss', unit: 'Est. loss · 24h', Icon: ArrowDownRight, description: 'Estimated losses on the last 24 hours of trades, using current quotes for net coins bought.' }
	] as const;
	const actors = [{ id: 'player', label: 'Players' }, { id: 'bot', label: 'Bots' }, { id: 'all', label: 'Everyone' }] as const;
	const podiumColors = ['border-amber-500/30 bg-amber-500/8', 'border-slate-400/30 bg-slate-500/8', 'border-orange-700/30 bg-orange-500/8'];
	const podiumText = ['text-amber-600 dark:text-amber-400', 'text-slate-500 dark:text-slate-300', 'text-orange-700 dark:text-orange-400'];
	const pageSize = 9;
	type BoardId = (typeof boards)[number]['id'];
	type Entry = {
		userId?: number;
		id?: number;
		username: string;
		name: string;
		image: string | null;
		nameColor?: string | null;
		founderBadge?: boolean;
		isBot: boolean;
		baseCurrencyBalance?: number | string;
		totalPortfolioValue?: number;
		totalExtracted?: number;
		totalLoss?: number;
		liquidityRatio?: number;
	};
	type Rankings = Record<BoardId, Entry[]> & { asOf: string };
	let boardId = $state<BoardId>('paperMillionaires');
	let actor = $state<(typeof actors)[number]['id']>('player');
	let query = $state('');
	let search = $derived((page.url.searchParams.get('search') ?? '').trim().replace(/^@/, '').slice(0, 60));
	let searchPage = $state(0);
	let rankings = $state<Rankings | null>(null);
	let results = $state<Entry[]>([]);
	let total = $state(0);
	let status = $state<'loading' | 'ready' | 'error'>('loading');
	let request: AbortController | undefined;
	let active = $derived(boards.find(board => board.id === boardId) ?? boards[0]);
	let entries = $derived(rankings?.[active.id] ?? []);

	$effect(() => { query = search; });
	$effect(() => {
		void load(actor, search, searchPage * pageSize, true);
		return () => request?.abort();
	});

	onMount(() => {
		const refresh = setInterval(() => {
			if (!search && document.visibilityState === 'visible') void load(actor, '', 0, false);
		}, 60_000);
		return () => clearInterval(refresh);
	});

	async function load(scope: typeof actor, term: string, offset: number, showLoading: boolean) {
		request?.abort();
		const controller = new AbortController();
		request = controller;
		if (showLoading) status = 'loading';
		const params = new URLSearchParams({ actor: scope });
		if (term) {
			params.set('search', term);
			params.set('limit', String(pageSize));
			params.set('offset', String(offset));
		}
		try {
			const response = await fetch(`/api/leaderboard?${params}`, {
				cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)])
			});
			if (!response.ok) throw new Error('Could not load rankings');
			const data = await response.json();
			if (controller.signal.aborted) return;
			if (term) {
				results = data.results;
				total = data.total;
			} else {
				rankings = data;
			}
			status = 'ready';
		} catch {
			if (!controller.signal.aborted && showLoading) status = 'error';
		}
	}

	function applySearch(value: string) {
		const url = new URL(page.url);
		const term = value.trim().replace(/^@/, '');
		searchPage = 0;
		if (term) url.searchParams.set('search', term);
		else url.searchParams.delete('search');
		void goto(url, { keepFocus: true, noScroll: true });
	}

	function refresh() {
		return load(actor, search, searchPage * pageSize, true);
	}

	function amount(entry: Entry) {
		const value = Number(entry[active.metric] ?? 0);
		return active.id === 'biggestLosers' ? -value : value;
	}
</script>

<SEO title="Leaderboard - Rugplay" description="Compare the top portfolios, cash balances, and trading activity across Rugplay players and bots." />
<PullToRefresh onRefresh={refresh} />

{#snippet account(entry: Entry, large = false)}
	<Avatar.Root class={large ? 'size-12 shrink-0 sm:size-14' : 'size-10 shrink-0'}>
		<Avatar.Image src={getPublicUrl(entry.image)} alt="" />
		<Avatar.Fallback>{entry.name?.charAt(0) || '?'}</Avatar.Fallback>
	</Avatar.Root>
	<div class="min-w-0">
		<div class="flex items-center gap-1.5">
			<UserName name={entry.name} nameColor={entry.nameColor} founderBadge={entry.founderBadge} class="truncate font-semibold" />
			{#if entry.isBot}<Badge variant="outline" class="text-muted-foreground shrink-0"><Bot class="size-3" /> Bot</Badge>{/if}
		</div>
		<p class="text-muted-foreground truncate text-xs">@{entry.username}</p>
	</div>
{/snippet}

<div class="mx-auto max-w-6xl space-y-5 py-5 sm:py-8">
	<header class="from-primary/12 to-card overflow-hidden rounded-2xl border bg-gradient-to-br p-5 sm:p-8">
		<div class="flex flex-wrap items-start justify-between gap-4">
			<div>
				<p class="text-primary flex items-center gap-2 text-xs font-semibold tracking-wider uppercase"><Trophy class="size-4" /> Rugplay rankings</p>
				<h1 class="mt-2 text-3xl font-bold tracking-tight sm:text-5xl">Leaderboard</h1>
				<p class="text-muted-foreground mt-2 max-w-lg text-sm sm:text-base">See who has the biggest portfolio, who holds the most cash, and who’s moving money through the market.</p>
			</div>
			<Button href="/season" variant="outline">Season standings <ArrowUpRight class="size-4" /></Button>
		</div>
	</header>

	<div class="bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
		<div role="group" aria-label="Account type" class="flex flex-wrap gap-1">
			{#each actors as option (option.id)}
				<Button size="sm" variant={actor === option.id ? 'secondary' : 'ghost'} aria-pressed={actor === option.id} onclick={() => { actor = option.id; searchPage = 0; }}>{option.label}</Button>
			{/each}
		</div>
		<form class="flex min-w-0 flex-1 items-center gap-1.5 sm:max-w-sm" onsubmit={event => { event.preventDefault(); applySearch(query); }}>
			<Input bind:value={query} aria-label="Find an account" placeholder="Find an account…" type="search" maxlength={60} />
			{#if search}<Button variant="ghost" size="icon" type="button" aria-label="Clear account search" onclick={() => { query = ''; applySearch(''); }}><X /></Button>{/if}
			<Button variant="outline" size="icon" type="submit" aria-label="Search accounts"><Search /></Button>
		</form>
	</div>

	{#if !search}
		<div role="group" aria-label="Rank by" class="grid grid-cols-2 gap-2 sm:grid-cols-4">
			{#each boards as board (board.id)}
				<Button variant={boardId === board.id ? 'default' : 'outline'} aria-pressed={boardId === board.id} class="justify-start sm:justify-center" onclick={() => boardId = board.id}><board.Icon class="size-4" />{board.label}</Button>
			{/each}
		</div>
	{/if}

	{#if status === 'loading'}
		<div class="text-muted-foreground min-h-32 rounded-xl border p-6 text-sm" role="status">{search ? 'Finding accounts…' : 'Loading rankings…'}</div>
	{:else if status === 'error'}
		<div class="rounded-xl border p-6"><p class="mb-3 text-sm">The leaderboard couldn’t be loaded.</p><Button variant="outline" onclick={refresh}><RefreshCw class="size-4" /> Try again</Button></div>
	{:else if search}
		<Card.Root>
			<Card.Header><Card.Title>Search results</Card.Title><Card.Description>{total.toLocaleString()} {total === 1 ? 'account' : 'accounts'} matching “{search}”</Card.Description></Card.Header>
			<Card.Content class="space-y-2">
				{#each results as entry (entry.id)}
					<a href={`/user/${encodeURIComponent(entry.username)}`} data-user-preview={entry.id} class="hover:bg-muted/50 flex items-center justify-between gap-3 rounded-lg border p-3">
						<div class="flex min-w-0 items-center gap-3">{@render account(entry)}</div>
						<span class="shrink-0 font-mono text-sm" title={String(entry.totalPortfolioValue ?? 0)}>{formatValue(entry.totalPortfolioValue ?? 0, true)}</span>
					</a>
				{:else}<p class="text-muted-foreground py-3 text-sm">No accounts on this page.</p>{/each}
			</Card.Content>
			{#if total > pageSize || searchPage > 0}
				<Card.Footer class="justify-between gap-2">
					<Button size="sm" variant="outline" disabled={searchPage === 0} onclick={() => searchPage--}><ChevronLeft class="size-4" /> Previous</Button>
					<span class="text-muted-foreground text-xs">Page {searchPage + 1}</span>
				<Button size="sm" variant="outline" disabled={(searchPage + 1) * pageSize >= total} onclick={() => searchPage++}>Next <ChevronRight class="size-4" /></Button>
				</Card.Footer>
			{/if}
		</Card.Root>
	{:else}
		<section aria-label={`${active.label} rankings`} class="space-y-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div><h2 class="text-xl font-semibold">{active.label} leaders</h2><p class="text-muted-foreground text-sm">{active.description}</p></div>
				{#if rankings}<Button size="sm" variant="ghost" onclick={refresh}><RefreshCw class="size-4" /> Updated {new Date(rankings.asOf).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Button>{/if}
			</div>
			{#if entries.length}
				<div class="grid gap-3 md:grid-cols-3">
					{#each entries.slice(0, 3) as entry, index (entry.userId)}
						<a href={`/user/${encodeURIComponent(entry.username)}`} data-user-preview={entry.userId} class="flex flex-col gap-3 rounded-xl border p-4 transition-shadow hover:shadow-md {podiumColors[index]}">
							<div class="flex items-center gap-2 text-xs font-semibold tracking-wide uppercase {podiumText[index]}">
								{#if index === 0}<Crown class="size-4" />{:else}<Medal class="size-4" />{/if} #{index + 1}
							</div>
							<div class="flex min-w-0 items-center gap-3">{@render account(entry, true)}</div>
							<div class="mt-auto border-t border-current/10 pt-3">
								<p class="font-mono text-2xl font-semibold" title={String(amount(entry))}>{formatValue(amount(entry), true)}</p>
								<p class="text-muted-foreground mt-1 text-xs">{active.unit}{#if active.id === 'paperMillionaires' && entry.liquidityRatio !== undefined} · {Math.round(entry.liquidityRatio * 100)}% cash{/if}</p>
							</div>
						</a>
					{/each}
				</div>
				{#if entries.length > 3}
					<ol start="4" class="bg-card divide-y overflow-hidden rounded-xl border">
						{#each entries.slice(3) as entry, index (entry.userId)}
							<li>
								<a href={`/user/${encodeURIComponent(entry.username)}`} data-user-preview={entry.userId} class="hover:bg-muted/50 grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 p-3 sm:gap-4 sm:px-4">
									<span class="text-muted-foreground font-mono text-sm">{index + 4}</span>
									<div class="flex min-w-0 items-center gap-2">{@render account(entry)}</div>
									<span class="font-mono text-sm font-semibold" title={String(amount(entry))}>{formatValue(amount(entry), true)}</span>
								</a>
							</li>
						{/each}
					</ol>
				{/if}
			{:else}
				<p class="text-muted-foreground rounded-xl border border-dashed p-6 text-center text-sm">No qualifying accounts in this ranking yet.</p>
			{/if}
		</section>
	{/if}
</div>
