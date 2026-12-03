<script lang="ts" module>
	import type { UserProfile, UserStats } from '$lib/types/user-profile';
	type CachedProfile = { profile: UserProfile; stats: Pick<UserStats, 'baseCurrencyBalance' | 'totalPortfolioValue'> };

	const CACHE_TTL_MS = 60_000;
	const MAX_CACHED = 100;
	const profileCache = new Map<string, { at: number; request: Promise<CachedProfile | null> }>();

	function loadProfile(id: string): Promise<CachedProfile | null> {
		const cached = profileCache.get(id);
		if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.request;

		const request = fetch(`/api/user/${encodeURIComponent(id)}?view=preview`, { signal: AbortSignal.timeout(8000) })
			.then((response) => (response.ok ? (response.json() as Promise<CachedProfile>) : null))
			.catch(() => null);

		if (profileCache.size >= MAX_CACHED) {
			const oldest = profileCache.keys().next().value;
			if (oldest) profileCache.delete(oldest);
		}
		profileCache.set(id, { at: Date.now(), request });
		request.then((result) => {
			if (!result && profileCache.get(id)?.request === request) profileCache.delete(id);
		});
		return request;
	}
</script>

<script lang="ts">
	import * as Avatar from '$lib/components/ui/avatar';
	import { Badge } from '$lib/components/ui/badge';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ProfileBadges from './ProfileBadges.svelte';
	import { getCosmetic } from '$lib/data/shop-catalog';
	import { getPublicUrl, formatValue } from '$lib/utils';
	import { Calendar, Wallet } from 'lucide-svelte';
	import UserName from './UserName.svelte';

	let { userId, showBio = true }: { userId: number | string, showBio?: boolean } = $props();

	let userData = $state<CachedProfile | null>(null);
	let loading = $state(true);
	let error = $state(false);

	async function fetchUserData(id: string, signal: AbortSignal) {
		loading = true;
		error = false;

		try {
			const result = await loadProfile(id);
			if (signal.aborted) return;
			if (result) userData = result;
			else error = true;
		} catch (e) {
			if (signal.aborted) return;
			console.error('Failed to fetch user data:', e);
			error = true;
		} finally {
			if (!signal.aborted) loading = false;
		}
	}

	$effect(() => {
		if (userId) {
			const abortController = new AbortController();
			fetchUserData(String(userId), abortController.signal);

			return () => {
				abortController.abort();
			};
		}
	});

	let profile = $derived(userData?.profile);
	let stats = $derived(userData?.stats);
	let extraBadges = $derived(Math.max(0, (profile?.customBadges?.length ?? 0) - 5));
</script>

<div class="p-4">
	{#if loading}
		<div class="flex gap-4">
			<Skeleton class="size-14 shrink-0 rounded-full" />
			<div class="min-w-0 flex-1 space-y-2">
				<div class="flex items-center space-x-2">
					<Skeleton class="h-5 w-[150px]" />
					<Skeleton class="h-5 w-[80px]" />
				</div>
				<Skeleton class="h-4 w-[130px]" />
				<Skeleton class="h-4 w-[200px]" />
				<Skeleton class="h-4 w-[200px]" />
				<Skeleton class="h-4 w-[200px]" />
				<Skeleton class="h-4 w-[200px]" />
				<div class="space-y-1 pt-2">
					<div class="flex items-center justify-between">
						<Skeleton class="h-4 w-[80px]" />
						<Skeleton class="h-4 w-[100px]" />
					</div>
					<div class="flex items-center justify-between">
						<Skeleton class="h-4 w-[50px]" />
						<Skeleton class="h-4 w-[90px]" />
					</div>
				</div>
				<Skeleton class="h-4 w-[180px]" />
			</div>
		</div>
	{:else if error}
		<div class="flex items-center justify-center py-8">
			<span class="text-muted-foreground text-sm">Failed to load profile</span>
		</div>
	{:else if profile}
		<div class="flex gap-4">
			<Avatar.Root class="h-14 w-14 shrink-0 {getCosmetic('avatarframe', profile.avatarFrame)?.classes ?? ''}">
				<Avatar.Image src={getPublicUrl(profile.image)} alt={profile.name} />
				<Avatar.Fallback class="text-sm">{profile.name?.charAt(0) || '?'}</Avatar.Fallback>
			</Avatar.Root>
			<div class="min-w-0 flex-1 space-y-1">
				<h4 class="min-w-0 truncate text-sm font-semibold"><UserName name={profile.name} nameColor={profile.nameColor} /></h4>
				<p class="text-muted-foreground truncate text-sm">@{profile.username}</p>
				{#if getCosmetic('profiletitle', profile.profileTitle)}
					{@const title = getCosmetic('profiletitle', profile.profileTitle)!}
					<p class="text-xs font-medium {title.classes}" style={title.style ?? ''}>{title.label}</p>
				{/if}

				{#if profile.bio && showBio}
					<p class="text-sm">{profile.bio}</p>
				{/if}

			</div>
		</div>
		<div class="mt-3 space-y-2">
			<div class="flex flex-wrap items-center gap-1.5">
				<ProfileBadges user={{ ...profile, customBadges: profile.customBadges?.slice(0, 5) }} showId={false} size="sm" />
				{#if extraBadges}<Badge variant="secondary">+{extraBadges}</Badge>{/if}
			</div>
				{#if stats}
					<div class="space-y-1 pt-2">
						<div class="flex items-center justify-between">
							<span class="text-muted-foreground flex items-center gap-1 text-xs">
								<Wallet class="size-3" />
								Portfolio
							</span>
							<span class="font-mono text-sm font-medium">
								{formatValue(stats.totalPortfolioValue, true)}
							</span>
						</div>

						<div class="flex items-center justify-between">
							<span class="text-muted-foreground flex items-center gap-1 text-xs">
								<Wallet class="size-3" />
								Cash
							</span>
							<span class="text-success font-mono text-sm font-medium">
								{formatValue(stats.baseCurrencyBalance)}
							</span>
						</div>
					</div>
				{/if}

				<div class="flex items-center pt-2">
					<Calendar class="mr-2 size-4 opacity-70" />
					<span class="text-muted-foreground text-xs">
						Joined {new Date(profile.createdAt).toLocaleDateString('en-US', {
							year: 'numeric',
							month: 'long'
						})}
					</span>
				</div>
		</div>
	{/if}
</div>
