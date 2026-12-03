<script lang="ts">
	import { ArrowUpRight, FileText } from 'lucide-svelte';
	import type { Snippet } from 'svelte';
	import SEO from './SEO.svelte';

	let { title, description, summary, sections, related, children }: {
		title: string;
		description: string;
		summary: string[];
		sections: { id: string; title: string }[];
		related: { href: string; label: string };
		children: Snippet;
	} = $props();
</script>

<SEO title={`${title} - Rugplay`} {description} />

<div class="mx-auto max-w-5xl space-y-6 py-5 sm:py-8">
	<header class="from-primary/10 to-card flex items-start gap-4 rounded-2xl border bg-gradient-to-br p-5 sm:p-8">
		<div class="bg-background text-primary rounded-xl border p-3"><FileText class="size-5 sm:size-6" /></div>
		<div class="space-y-2">
			<p class="text-muted-foreground text-xs font-medium tracking-wider uppercase">Rugplay policies</p>
			<h1 class="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
			<p class="text-muted-foreground max-w-2xl text-sm sm:text-base">{description}</p>
			<p class="text-muted-foreground text-xs">Last updated <time datetime="2026-12-03">December 3, 2026</time></p>
		</div>
	</header>

	<div class="bg-muted/30 rounded-xl border p-4 sm:p-5">
		<h2 class="mb-2 text-sm font-semibold">At a glance</h2>
		<ul class="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
			{#each summary as item (item)}<li>{item}</li>{/each}
		</ul>
	</div>

	<div class="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
		<nav aria-label={`${title} contents`} class="bg-card h-fit rounded-xl border p-3 md:sticky md:top-20">
			<p class="px-2 pt-1 pb-2 text-xs font-semibold">On this page</p>
			<ol class="grid gap-0.5 sm:grid-cols-2 md:grid-cols-1">
				{#each sections as section, index (section.id)}
					<li><a href={`#${section.id}`} class="text-muted-foreground hover:bg-muted hover:text-foreground block rounded-md px-2 py-1.5 text-sm"><span class="font-mono text-xs">{index + 1}.</span> {section.title}</a></li>
				{/each}
			</ol>
			<a href={related.href} class="text-primary mt-3 flex items-center gap-1.5 border-t px-2 pt-3 text-sm font-medium hover:underline">{related.label}<ArrowUpRight class="size-3.5" /></a>
		</nav>

		<article class="min-w-0 space-y-6 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:leading-relaxed [&_p]:leading-relaxed [&_section]:scroll-mt-24 [&_section]:space-y-3 [&_section]:rounded-xl [&_section]:border [&_section]:bg-card [&_section]:p-4 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 sm:[&_section]:p-6">
			{@render children()}
		</article>
	</div>
</div>
