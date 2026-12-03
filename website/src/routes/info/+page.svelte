<script lang="ts">
	import SEO from '$lib/components/self/SEO.svelte';
	import * as Card from '$lib/components/ui/card';
	import { formatValue } from '$lib/utils';

	let { data } = $props();
	const groups = [
		{ title: 'Markets', pages: [
			{ title: 'Market', href: '/market', text: 'Find coins and open their trade forms.' },
			{ title: 'Create a coin', href: '/coin/create', text: 'Launch a one-billion-token coin with a cash-backed pool.' },
			{ title: 'Live trades', href: '/live', text: 'Watch buys and sells as they happen, including bot activity.' },
			{ title: 'Treemap', href: '/treemap', text: 'Compare market size and price changes at a glance.' }
		] },
		{ title: 'Money and items', pages: [
			{ title: 'Portfolio', href: '/portfolio', text: 'See cash, coin holdings, and what you paid for them.' },
			{ title: 'Transactions', href: '/transactions', text: 'Look up trades and transfers.' },
			{ title: 'Earn', href: '/earn', text: 'Collect your allowance and earn interest on savings.' },
			{ title: 'Shop', href: '/shop', text: 'Open crates and equip cosmetics using gems.' }
		] },
		{ title: 'Play and compete', pages: [
			{ title: 'Arcade', href: '/arcade', text: 'Play games with your simulated cash.' },
			{ title: 'Seasons', href: '/season', text: 'Enter ranked play and compare your portfolio’s growth.' },
			{ title: 'Leaderboard', href: '/leaderboard', text: 'Compare results and find other players.' },
			{ title: 'Achievements', href: '/achievements', text: 'Track milestones and claim your rewards.' }
		] },
		{ title: 'Account and reference', pages: [
			{ title: 'Settings', href: '/settings', text: 'Manage your account, sound, and notifications.' },
			{ title: 'Notifications', href: '/notifications', text: 'See transfers, market closures, and other account activity.' },
			{ title: 'Prestige', href: '/prestige', text: 'Review prestige requirements and what a reset changes.' },
			{ title: 'API reference', href: '/api', text: 'Read the developer reference for market data.' }
		] }
	];
</script>

<SEO title="Info - Rugplay" description="Rugplay's market statistics and guide to trading, earning, and playing." />

<div class="container mx-auto max-w-6xl space-y-6 py-6 sm:px-6">
	<header class="space-y-2">
		<h1 class="text-3xl font-bold">Rugplay Info</h1>
		<p class="text-muted-foreground">See what’s happening and find your way around the simulator.</p>
	</header>
	<div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
		{#each [
			['Listed coins', data.stats.markets.toLocaleString()],
			['Players', data.stats.players.toLocaleString()],
			['Bot accounts', data.stats.bots.toLocaleString()],
			['Trades (24h)', data.stats.trades.toLocaleString()],
			['Volume (24h)', formatValue(data.stats.volume)]
		] as [label, value] (label)}
			<Card.Root class="gap-1 py-4"><Card.Content>
				<p class="text-muted-foreground text-xs">{label}</p>
				<p class="mt-1 font-mono text-lg font-semibold">{value}</p>
			</Card.Content></Card.Root>
		{/each}
	</div>
	<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
		{#each groups as group (group.title)}
			<Card.Root class="gap-3">
				<Card.Header><Card.Title>{group.title}</Card.Title></Card.Header>
				<Card.Content class="divide-y">
					{#each group.pages as item (item.href)}
						<a href={item.href} class="hover:bg-muted/50 block rounded-md p-2">
							<span class="font-medium">{item.title} →</span>
							<p class="text-muted-foreground text-sm">{item.text}</p>
						</a>
					{/each}
				</Card.Content>
			</Card.Root>
		{/each}
	</div>
	<Card.Root class="gap-3">
		<Card.Header><Card.Title>How prices and payouts work</Card.Title></Card.Header>
		<Card.Content class="text-muted-foreground space-y-3 text-sm">
			<p>A pool’s cash divided by its tokens gives the quote for one token. A trade moves that quote. The preview shows the estimated amount you’ll actually get, after fees.</p>
			<p>Supply includes tokens still in the pool. Holder value on bot listings estimates what all holders could sell for together. If an admin deletes a market, its remaining pool cash is shared among holders in proportion to their tokens.</p>
			<p>Everything here is simulated. <a href="/about" class="text-primary underline">About Rugplay</a> · <a href="/api" class="text-primary underline">API documentation</a> · <a href="/legal/terms" class="text-primary underline">Terms</a> · <a href="/legal/privacy" class="text-primary underline">Privacy</a></p>
		</Card.Content>
	</Card.Root>
</div>
