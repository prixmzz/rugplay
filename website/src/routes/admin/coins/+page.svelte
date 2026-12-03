<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import * as Card from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Button } from '$lib/components/ui/button';
	import AdminCoinManageDialog from '$lib/components/self/AdminCoinManageDialog.svelte';
	import type { PageData } from './$types';
	let { data }: { data: PageData } = $props();
	let selected = $state<PageData['coins'][number] | null>(null);
	let open = $state(false);
</script>

<Card.Root>
	<Card.Header><Card.Title>Manage coins</Card.Title><Card.Description>Find listed, delisted, and deleted markets.</Card.Description></Card.Header>
	<Card.Content class="space-y-3">
		<form action="/admin/coins" method="GET" class="flex gap-2">
			<Input name="q" value={data.search} placeholder="Coin name or symbol" aria-label="Find a coin" />
			<Button type="submit">Search</Button>
		</form>
		<div class="divide-y">
			{#each data.coins as market (market.id)}
				<div class="flex items-center justify-between gap-3 py-2">
					<div class="min-w-0">
						<a href={`/coin/${market.symbol}`} class="block truncate text-sm font-medium hover:underline">{market.name} (*{market.symbol})</a>
						<p class="text-muted-foreground text-xs">{market.deletedAt ? 'Deleted' : market.isListed ? 'Listed' : 'Delisted'}{market.isLocked && !market.deletedAt ? ' · Locked' : ''}</p>
					</div>
					{#if !market.deletedAt}
						<Button variant="outline" size="sm" onclick={() => { selected = market; open = true; }}>Manage</Button>
					{/if}
				</div>
			{:else}
				<p class="text-muted-foreground py-3 text-sm">No matching markets.</p>
			{/each}
		</div>
	</Card.Content>
</Card.Root>

{#if selected}
	<AdminCoinManageDialog bind:open coin={selected} onSuccess={invalidateAll} />
{/if}
