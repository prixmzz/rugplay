<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { ShieldCheck } from 'lucide-svelte';
	let { children } = $props();
	const sections = [
		{ label: 'Users', href: '/admin/users' },
		{ label: 'Coins', href: '/admin/coins' },
		{ label: 'Badges', href: '/admin/badges' },
		{ label: 'Seasons', href: '/admin/seasons' },
		{ label: 'Promo codes', href: '/admin/promo' },
		{ label: 'Bot activity', href: '/admin/bots' }
	];
	let section = $derived(sections.find(item => item.href === page.url.pathname) ?? sections[0]);
</script>

<div class="container mx-auto max-w-7xl space-y-5 py-6 sm:px-6">
	<header class="bg-card flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 sm:p-5">
		<div class="flex items-center gap-3">
			<div class="bg-primary/10 text-primary rounded-xl p-3"><ShieldCheck class="size-6" /></div>
			<div><p class="text-muted-foreground text-xs uppercase tracking-wide">Admin workspace</p><h1 class="text-xl font-semibold">{section.label}</h1></div>
		</div>
		<label class="flex flex-col gap-1 text-xs font-medium">
			<span class="text-muted-foreground">Switch section</span>
			<select class="bg-background min-w-48 rounded-lg border px-3 py-2 text-sm" value={section.href} onchange={event => goto(event.currentTarget.value)}>
				{#each sections as item (item.href)}<option value={item.href}>{item.label}</option>{/each}
			</select>
		</label>
	</header>
	{@render children()}
</div>
