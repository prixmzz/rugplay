<script lang="ts">
	import { page } from '$app/state';
	let { children } = $props();
	const sections = [
		{ label: 'Users', href: '/admin/users' },
		{ label: 'Coins', href: '/admin/coins' },
		{ label: 'Badges', href: '/admin/badges' },
		{ label: 'Seasons', href: '/admin/seasons' },
		{ label: 'Promo codes', href: '/admin/promo' },
		{ label: 'Bot activity', href: '/admin/bots' }
	];
</script>

<div class="container mx-auto max-w-7xl space-y-5 py-6 sm:px-6">
	<header class="bg-card rounded-xl border p-4 sm:p-5">
		<p class="text-muted-foreground text-xs font-medium uppercase tracking-wide">Administration</p>
		<h1 class="mt-1 text-2xl font-semibold">Manage Rugplay</h1>
		<nav aria-label="Administration" class="mt-4 flex flex-wrap gap-1.5">
			{#each sections as section (section.href)}
				{@const active = page.url.pathname === section.href}
				<a href={section.href} aria-current={active ? 'page' : undefined}
					class="rounded-md px-3 py-2 text-sm font-medium {active ? 'bg-primary text-primary-foreground' : 'bg-muted/60 hover:bg-muted'}">{section.label}</a>
			{/each}
		</nav>
	</header>
	{@render children()}
</div>
