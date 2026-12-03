<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import * as Card from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Badge } from '$lib/components/ui/badge';
	import type { CustomBadge } from '$lib/types/user-profile';

	let badges = $state<CustomBadge[]>([]);
	let name = $state('');
	let description = $state('');
	let icon = $state('★');
	let color = $state('#8b5cf6');
	let saving = $state(false);
	onMount(() => {
		void fetch('/api/admin/badges').then(async (r) => {
			if (!r.ok) throw new Error();
			badges = (await r.json()).badges;
		}).catch(() => toast.error('Could not load badges'));
	});
	async function createBadge(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		saving = true;
		try {
			const response = await fetch('/api/admin/badges', {
				method: 'POST', headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name, description, icon, color })
			});
			const result = await response.json();
			if (!response.ok) throw new Error(result.message || 'Could not create badge');
			badges = [...badges, result.badge];
			name = '';
			description = '';
			toast.success('Badge created');
		} catch (error) { toast.error((error as Error).message); }
		finally { saving = false; }
	}
</script>

<div class="grid gap-4 lg:grid-cols-2">
	<Card.Root>
		<Card.Header><Card.Title>Create a custom badge</Card.Title><Card.Description>Assign badges from the Rewards tab when managing a user.</Card.Description></Card.Header>
		<Card.Content>
			<form class="space-y-3" onsubmit={createBadge}>
				<label class="block space-y-1 text-sm">Badge name <Input required minlength={2} maxlength={40} bind:value={name} /></label>
				<label class="block space-y-1 text-sm">Description <Input maxlength={160} bind:value={description} /></label>
				<div class="grid grid-cols-2 gap-3">
					<label class="block space-y-1 text-sm">Icon or emoji <Input maxlength={16} bind:value={icon} /></label>
					<label class="block space-y-1 text-sm">Accent color <Input type="color" bind:value={color} /></label>
				</div>
				<Button type="submit" disabled={saving}>Create badge</Button>
			</form>
		</Card.Content>
	</Card.Root>
	<Card.Root>
		<Card.Header><Card.Title>Custom badges</Card.Title></Card.Header>
		<Card.Content class="space-y-3">
			{#each badges as badge (badge.id)}
				<div class="rounded-lg border p-3">
					<Badge variant="outline" style={`border-color: ${badge.color}`}>{badge.icon} {badge.name}</Badge>
					{#if badge.description}<p class="text-muted-foreground mt-1 text-sm">{badge.description}</p>{/if}
				</div>
			{:else}
				<p class="text-muted-foreground text-sm">No custom badges yet.</p>
			{/each}
		</Card.Content>
	</Card.Root>
</div>
