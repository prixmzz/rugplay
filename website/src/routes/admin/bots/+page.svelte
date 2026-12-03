<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';

	interface BotActivity {
		id: number;
		botUsername: string;
		botName: string;
		action: string;
		summary: string;
		success: boolean;
		createdAt: string;
	}

	let activities = $state<BotActivity[]>([]);
	let loading = $state(true);
	let refreshing = $state(false);
	let errorMessage = $state('');
	let searchQuery = $state('');
	let offset = $state(0);
	let hasMore = $state(false);
	let filteredActivities = $derived(
		activities.filter((activity) =>
			`${activity.botName} ${activity.botUsername} ${activity.action} ${activity.summary}`
				.toLowerCase()
				.includes(searchQuery.trim().toLowerCase())
		)
	);

	async function loadActivity(nextOffset = offset) {
		if (refreshing) return;
		refreshing = true;
		try {
			const response = await fetch(`/api/admin/bots/activity?limit=100&offset=${nextOffset}`, {
				cache: 'no-store'
			});
			if (!response.ok) throw new Error(`Request failed (${response.status})`);
			const result = (await response.json()) as {
				activities: BotActivity[];
				hasMore: boolean;
				offset: number;
			};
			activities = result.activities;
			hasMore = result.hasMore;
			offset = result.offset;
			errorMessage = '';
		} catch {
			errorMessage = 'Could not load bot activity. Check the database migration and try again.';
		} finally {
			loading = false;
			refreshing = false;
		}
	}

	function formatDate(value: string): string {
		return new Date(value).toLocaleString();
	}

	onMount(() => {
		void loadActivity();
		const interval = setInterval(() => {
			if (offset === 0) void loadActivity(0);
		}, 15_000);
		return () => clearInterval(interval);
	});
</script>

<svelte:head>
	<title>Bot Activity | Admin</title>
</svelte:head>

<div class="container mx-auto max-w-5xl space-y-5 py-6">
	<div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
		<div>
			<h1 class="text-2xl font-bold">Bot Activity</h1>
			<p class="text-sm text-muted-foreground">
				Recent bot actions and API results. This feed refreshes every 15 seconds.
			</p>
		</div>
		<Button variant="outline" onclick={() => loadActivity()} disabled={refreshing}>
			{refreshing ? 'Refreshing...' : 'Refresh'}
		</Button>
	</div>

	<label for="bot-activity-search" class="sr-only">Filter bot activity</label>
	<input
		id="bot-activity-search"
		bind:value={searchQuery}
		placeholder="Filter by bot or action..."
		class="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
	/>

	{#if errorMessage}
		<div role="alert" class="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
			{errorMessage}
		</div>
	{/if}

	{#if loading}
		<div class="rounded-lg border p-6 text-sm text-muted-foreground">Loading bot activity...</div>
	{:else if filteredActivities.length === 0}
		<div class="rounded-lg border p-6 text-sm text-muted-foreground">
			{searchQuery ? 'No activity matches that filter.' : 'No bot activity recorded yet.'}
		</div>
	{:else}
		<div class="space-y-3">
			<p class="text-xs text-muted-foreground">
				Page {Math.floor(offset / 100) + 1}: {filteredActivities.length} matching logs
			</p>
			{#each filteredActivities as activity (activity.id)}
				<article class="rounded-lg border bg-card p-4">
					<div class="flex flex-wrap items-center gap-2">
						<strong>{activity.botName}</strong>
						<span class="text-sm text-muted-foreground">@{activity.botUsername}</span>
						<span class="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">
							{activity.action.replaceAll('_', ' ')}
						</span>
						<span
							class={`rounded-full px-2 py-0.5 text-xs ${
								activity.success
									? 'bg-green-500/10 text-green-700 dark:text-green-400'
									: 'bg-destructive/10 text-destructive'
							}`}
						>
							{activity.success ? 'Success' : 'Failed'}
						</span>
					</div>
					<p class="mt-2 break-words text-sm">{activity.summary}</p>
					<time class="mt-2 block text-xs text-muted-foreground" datetime={activity.createdAt}>
						{formatDate(activity.createdAt)}
					</time>
				</article>
			{/each}
		</div>
	{/if}

	<div class="flex justify-between">
		<Button
			variant="outline"
			onclick={() => loadActivity(Math.max(0, offset - 100))}
			disabled={refreshing || offset === 0}
		>
			Newer
		</Button>
		<Button
			variant="outline"
			onclick={() => loadActivity(offset + 100)}
			disabled={refreshing || !hasMore}
		>
			Older
		</Button>
	</div>
</div>
