<script lang="ts">
	import type { UserProfile } from '$lib/types/user-profile';
	import { Bot, Flame, Hash, Rocket, ShieldCheck, Star, Trophy } from 'lucide-svelte';
	import { getPrestigeName, getPrestigeColor } from '$lib/utils';
	import type { SeasonTrophyTier } from '$lib/data/seasons';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import { Badge } from '$lib/components/ui/badge';
	import BadgeMark from './BadgeMark.svelte';

	let {
		user,
		showId = true,
		size = 'default'
	}: {
		user: UserProfile;
		showId?: boolean;
		size?: 'sm' | 'default';
	} = $props();

	let badgeClass = $derived(size === 'sm' ? 'text-xs' : '');
	let prestigeName = $derived(user.prestigeLevel ? getPrestigeName(user.prestigeLevel) : null);
	let prestigeColor = $derived(user.prestigeLevel ? getPrestigeColor(user.prestigeLevel) : 'text-gray-500');

	let best = $derived((user as any).bestTrophy ?? null);
	let seasonTrophies = $derived(
		((user as any).seasonTrophies ?? []) as Array<{ seasonName: string; rank: number }>
	);

	let trophyColor = $derived(
		best
			? {
					CHAMPION: 'text-yellow-500',
					RUNNER_UP: 'text-slate-400',
					THIRD: 'text-amber-700',
					TOP_10: 'text-purple-500',
					TOP_100: 'text-blue-500',
					PARTICIPANT: 'text-muted-foreground'
				}[best.tier as SeasonTrophyTier]
			: 'text-muted-foreground'
	);

</script>

<div class="flex flex-wrap items-center gap-1">
	{#if user.isBot}
		<Badge variant="outline" class="border-violet-500/50 text-violet-500 {badgeClass}"><Bot class="size-3.5" /> Bot</Badge>
	{/if}
	{#each user.customBadges ?? [] as badge (badge.id)}
		<BadgeMark {badge} extraClass={badgeClass} />
	{/each}
	{#if showId}
		<Badge variant="secondary" class="text-muted-foreground {badgeClass}"><Hash />{user.id} to join</Badge>
	{/if}
	{#if prestigeName}
		<Badge variant="secondary" class="{prestigeColor} {badgeClass}"><Star />{prestigeName}</Badge>
	{/if}
	{#if user.loginStreak && user.loginStreak > 1}
		<Badge variant="secondary" class="text-orange-500 {badgeClass}"><Flame />{user.loginStreak} day streak</Badge>
	{/if}
	{#if user.isAdmin}
		<Badge variant="secondary" class="text-primary {badgeClass}"><ShieldCheck />Admin</Badge>
	{/if}
	{#if user.founderBadge}
		<Badge variant="secondary" class="text-cyan-500 {badgeClass}"><Rocket />Supporter</Badge>
	{/if}
	{#if user.halloweenBadge2025}
		<Badge variant="secondary" class="text-primary {badgeClass}"><img src="/pumpkin.png" alt="" class="size-3.5" />Halloween 2025</Badge>
	{/if}
	{#if best}
		<Tooltip.Root>
			<Tooltip.Trigger>
				<div class="cursor-pointer rounded-full p-1 opacity-80 hover:opacity-100 {trophyColor} {badgeClass}">
					<Trophy class="h-4 w-4" />
				</div>
			</Tooltip.Trigger>
			<Tooltip.Content
				class="bg-secondary text-secondary-foreground ring-border ring-1"
				arrowClasses="bg-secondary"
			>
				<div class="space-y-1">
					{#each seasonTrophies as trophy (trophy.seasonName)}
						<p>{trophy.seasonName}: #{trophy.rank}</p>
					{/each}
				</div>
			</Tooltip.Content>
		</Tooltip.Root>
	{/if}
</div>
