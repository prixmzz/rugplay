<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { getBadgeIcon } from '$lib/data/badge-icons';
	import { getPublicUrl } from '$lib/utils';
	import type { CustomBadge } from '$lib/types/user-profile';
	let { badge, extraClass = '' }: { badge: CustomBadge; extraClass?: string } = $props();
	let Icon = $derived(getBadgeIcon(badge.icon));
</script>

<Badge variant="outline" class="gap-1.5 {extraClass}" style={`border-color: ${badge.color}`} title={`${badge.automatic ? 'Automatically earned · ' : ''}${badge.description || badge.name}`}>
	{#if badge.image}
		<img src={getPublicUrl(badge.image) ?? undefined} alt="" class="size-4 rounded object-contain" />
	{:else if Icon}
		<Icon class="size-3.5 shrink-0" />
	{:else}
		<span aria-hidden="true">{badge.icon}</span>
	{/if}
	{badge.name}
</Badge>
