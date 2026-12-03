<script lang="ts">
	import { onMount } from 'svelte';
	import { BadgePlus, ImagePlus, Search, Sparkles } from 'lucide-svelte';
	import { toast } from 'svelte-sonner';
	import * as Card from '$lib/components/ui/card';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import BadgeMark from '$lib/components/self/BadgeMark.svelte';
	import { BADGE_ICONS } from '$lib/data/badge-icons';
	import { MAX_BADGE_ART_SIZE } from '$lib/data/constants';
	import type { CustomBadge } from '$lib/types/user-profile';

	let catalog = $state<CustomBadge[]>([]);
	let search = $state('');
	let open = $state(false);
	let saving = $state(false);
	let name = $state('');
	let description = $state('');
	let icon = $state('lucide:star');
	let color = $state('#8b5cf6');
	let image = $state<File | null>(null);
	let imagePreview = $state<string | null>(null);
	let badges = $derived(catalog.filter(badge => badge.name.toLowerCase().includes(search.trim().toLowerCase())));

	onMount(() => {
		void fetch('/api/admin/badges').then(async response => {
			if (!response.ok) throw new Error('Could not load badges');
			catalog = (await response.json()).badges;
		}).catch((error) => toast.error(error.message));
		return () => { if (imagePreview) URL.revokeObjectURL(imagePreview); };
	});

	function setImage(file: File | null) {
		if (file && file.size > MAX_BADGE_ART_SIZE) {
			toast.error('Badge art must be at most 500 KB');
			return;
		}
		if (imagePreview) URL.revokeObjectURL(imagePreview);
		image = file;
		imagePreview = file ? URL.createObjectURL(file) : null;
	}

	function openEditor() {
		name = '';
		description = '';
		icon = 'lucide:star';
		color = '#8b5cf6';
		setImage(null);
		open = true;
	}

	async function createBadge(event: SubmitEvent) {
		event.preventDefault();
		if (saving) return;
		saving = true;
		try {
			const form = new FormData();
			form.set('name', name);
			form.set('description', description);
			form.set('icon', icon);
			form.set('color', color);
			if (image) form.set('image', image);
			const response = await fetch('/api/admin/badges', { method: 'POST', body: form });
			const result = await response.json();
			if (!response.ok) throw new Error(result.message || 'Could not create badge');
			catalog = [...catalog, result.badge].sort((a, b) => a.name.localeCompare(b.name));
			open = false;
			setImage(null);
			toast.success('Badge added to the catalog');
		} catch (error) { toast.error((error as Error).message); }
		finally { saving = false; }
	}
</script>

<Card.Root>
	<Card.Header class="flex flex-wrap items-start justify-between gap-3">
		<div><Card.Title class="flex items-center gap-2"><Sparkles class="size-5" /> Badge catalog</Card.Title><Card.Description>Design badges here and assign them from a user's Rewards editor.</Card.Description></div>
		<Button onclick={openEditor}><BadgePlus class="size-4" /> New badge</Button>
	</Card.Header>
	<Card.Content class="space-y-4">
		<label class="flex items-center gap-2"><Search class="text-muted-foreground size-4" /><Input aria-label="Find a badge" bind:value={search} placeholder="Find a badge" /></label>
		<div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
			{#each badges as badge (badge.id)}
				<div class="bg-muted/25 rounded-lg border p-3"><BadgeMark {badge} />{#if badge.description}<p class="text-muted-foreground mt-2 text-xs">{badge.description}</p>{/if}</div>
			{:else}<p class="text-muted-foreground text-sm">No matching badges.</p>{/each}
		</div>
	</Card.Content>
</Card.Root>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header><Dialog.Title>Design a badge</Dialog.Title><Dialog.Description>Choose a Lucide icon or upload your own artwork.</Dialog.Description></Dialog.Header>
		<form onsubmit={createBadge} class="space-y-4">
			<div class="bg-muted/40 flex items-center gap-3 rounded-lg border p-3">
				{#if imagePreview}<img src={imagePreview} class="size-10 rounded object-contain" alt="Badge artwork preview" />{/if}
				<BadgeMark badge={{ id: 0, name: name || 'Badge preview', description, icon, color }} />
			</div>
			<label class="block space-y-1 text-sm">Name<Input required minlength={2} maxlength={40} bind:value={name} /></label>
			<label class="block space-y-1 text-sm">Description<Input maxlength={160} bind:value={description} /></label>
			<div class="grid grid-cols-2 gap-3">
				<label class="space-y-1 text-sm">Icon<select class="bg-background w-full rounded-md border p-2" bind:value={icon}>{#each Object.keys(BADGE_ICONS) as key}<option value={`lucide:${key}`}>{key}</option>{/each}</select></label>
				<label class="space-y-1 text-sm">Accent color<Input type="color" bind:value={color} /></label>
			</div>
			<label for="badge-art" class="flex items-center gap-2 text-sm"><ImagePlus class="size-4" /> Optional custom image (500 KB max)</label>
			<input id="badge-art" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="max-w-full text-sm" onchange={event => {
				const file = event.currentTarget.files?.[0] ?? null;
				if (file && file.size > MAX_BADGE_ART_SIZE) event.currentTarget.value = '';
				setImage(file);
			}} />
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => open = false}>Cancel</Button>
				<Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Create badge'}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
