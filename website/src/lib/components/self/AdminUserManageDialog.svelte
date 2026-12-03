<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { goto } from '$app/navigation';
	import { ACHIEVEMENTS } from '$lib/data/achievements';
	import { NAME_COLOR_CATALOG } from '$lib/data/shop-catalog';
	import { toast } from 'svelte-sonner';
	import BadgeMark from './BadgeMark.svelte';
	import type { CustomBadge } from '$lib/types/user-profile';

	const profileFields: Array<{ key: string; label: string; multiline?: boolean }> = [
		{ key: 'name', label: 'Display name' },
		{ key: 'username', label: 'Username' },
		{ key: 'email', label: 'Email' },
		{ key: 'image', label: 'Image key or URL' },
		{ key: 'bio', label: 'Bio', multiline: true },
		{ key: 'banReason', label: 'Ban reason', multiline: true },
		{ key: 'nameColor', label: 'Equipped name color' }
	] as const;
	const numberFields: Array<{ key: string; label: string; integer?: boolean; date?: boolean }> = [
		{ key: 'baseCurrencyBalance', label: 'Cash balance ($)' },
		{ key: 'gems', label: 'Gems', integer: true },
		{ key: 'prestigeLevel', label: 'Prestige level', integer: true },
		{ key: 'loginStreak', label: 'Login streak', integer: true },
		{ key: 'lastRewardClaim', label: 'Last reward claim (local time)', date: true },
		{ key: 'totalRewardsClaimed', label: 'Total rewards claimed' },
		{ key: 'volumeMaster', label: 'Volume (0–1)' },
		{ key: 'arcadeWins', label: 'Arcade winnings' },
		{ key: 'arcadeLosses', label: 'Arcade losses' },
		{ key: 'totalArcadeWagered', label: 'Total arcade wagered' },
		{ key: 'totalArcadeGamesPlayed', label: 'Arcade games played', integer: true },
		{ key: 'arcadeWinStreak', label: 'Current arcade win streak', integer: true },
		{ key: 'arcadeBestWinStreak', label: 'Best arcade win streak', integer: true },
		{ key: 'cratesOpened', label: 'Crates opened', integer: true }
	] as const;
	const booleanFields = [
		{ key: 'emailVerified', label: 'Email verified' },
		{ key: 'isAdmin', label: 'Admin' },
		{ key: 'isBanned', label: 'Banned' },
		{ key: 'isBot', label: 'Automated bot' },
		{ key: 'volumeMuted', label: 'Mute volume' },
		{ key: 'halloweenBadge2025', label: 'Halloween 2025 badge' },
		{ key: 'founderBadge', label: 'Founder badge' },
		{ key: 'disableMentions', label: 'Disable mentions' }
	] as const;

	let {
		open = $bindable(false),
		userId,
		username,
		onSuccess
	} = $props<{
		open?: boolean;
		userId: number;
		username: string;
		onSuccess?: () => void | Promise<void>;
	}>();

	let textDraft = $state<Record<string, string>>({});
	let booleanDraft = $state<Record<string, boolean>>({});
	let grantAchievements = $state('');
	let revokeAchievements = $state('');
	let grantColors = $state('');
	let revokeColors = $state('');
	let ownedAchievements = $state<string[]>([]);
	let ownedColors = $state<string[]>([]);
	let loading = $state(false);
	let saving = $state(false);
	let loadedUserId = $state<number | null>(null);
	let originalText: Record<string, string> = {};
	let originalFlags: Record<string, boolean> = {};
	const panels = ['Profile', 'Balances', 'Access', 'Rewards'] as const;
	let panel = $state<(typeof panels)[number]>('Profile');
	let badgeCatalog = $state<CustomBadge[]>([]);
	let assignedBadges = $state<number[]>([]);
	let assigningBadge = $state(false);
	let selectedBadge = $state(0);
	let chosenBadge = $derived(badgeCatalog.find(badge => badge.id === selectedBadge));

	function toLocalDateTime(value: unknown): string {
		if (typeof value !== 'string' || !value) return '';
		const date = new Date(value);
		if (!Number.isFinite(date.getTime())) return '';
		return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
			.toISOString()
			.slice(0, 16);
	}

	async function loadUser(id: number, signal: AbortSignal) {
		loading = true;
		loadedUserId = null;
		badgeCatalog = [];
		assignedBadges = [];
		selectedBadge = 0;
		panel = 'Profile';
		try {
			const [response, badgesResponse] = await Promise.all([
				fetch(`/api/admin/users/${id}`, { signal }),
				fetch(`/api/admin/users/${id}/badges`, { signal })
			]);
			const result = await response.json().catch(() => null);
			if (signal.aborted) return;
			if (!response.ok) {
				toast.error(result?.message || 'Failed to load user details');
				return;
			}

			const record = result.user as Record<string, unknown>;
			textDraft = Object.fromEntries(
				[...profileFields.map((field) => field.key), ...numberFields.map((field) => field.key)].map(
					(key) => [
						key,
						key === 'lastRewardClaim'
							? toLocalDateTime(record[key])
							: record[key] == null
								? ''
								: String(record[key])
					]
				)
			);
			booleanDraft = Object.fromEntries(
				booleanFields.map((field) => [field.key, record[field.key] === true])
			);
			originalText = { ...textDraft };
			originalFlags = { ...booleanDraft };
			ownedAchievements = (result.achievements ?? []).map(
				(entry: { id: string }) => entry.id
			);
			ownedColors = (result.inventory ?? [])
				.filter((entry: { type: string }) => entry.type === 'namecolor')
				.map((entry: { key: string }) => entry.key);
			grantAchievements = '';
			revokeAchievements = '';
			grantColors = '';
			revokeColors = '';
			if (badgesResponse.ok) {
				const result = await badgesResponse.json();
				if (signal.aborted) return;
				badgeCatalog = result.badges;
				assignedBadges = result.assigned.map((badge: CustomBadge) => badge.id);
			}
			loadedUserId = id;
		} catch {
			if (!signal.aborted) toast.error('Failed to load user details');
		} finally {
			if (!signal.aborted) loading = false;
		}
	}

	$effect(() => {
		if (!open) return;
		const controller = new AbortController();
		void loadUser(userId, controller.signal);
		return () => controller.abort();
	});

	async function setBadge(id: number, assigned: boolean) {
		const account = userId;
		assigningBadge = true;
		try {
			const response = await fetch(`/api/admin/users/${account}/badges`, {
				method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ badgeId: id, assigned })
			});
			if (!response.ok) throw new Error((await response.json()).message || 'Could not update badge');
			if (userId !== account) return;
			assignedBadges = assigned ? [...assignedBadges, id] : assignedBadges.filter((badge) => badge !== id);
			await onSuccess?.();
			toast.success(assigned ? 'Badge assigned' : 'Badge removed');
		} catch (error) { toast.error((error as Error).message); }
		finally { assigningBadge = false; }
	}

	function splitIds(value: string): string[] {
		return [...new Set(value.split(',').map((entry) => entry.trim()).filter(Boolean))];
	}

	async function save() {
		if (saving || loading || loadedUserId !== userId) return;
		saving = true;

		try {
			const updates: Record<string, string | boolean | null> = Object.fromEntries([
				...Object.entries(textDraft).filter(([key, value]) => originalText[key] !== value),
				...Object.entries(booleanDraft).filter(([key, value]) => originalFlags[key] !== value)
			]);
			if ('lastRewardClaim' in updates) {
				updates.lastRewardClaim = textDraft.lastRewardClaim ? new Date(textDraft.lastRewardClaim).toISOString() : null;
			}
			const response = await fetch(`/api/admin/users/${userId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					updates,
					grantAchievements: splitIds(grantAchievements),
					revokeAchievements: splitIds(revokeAchievements),
					grantColors: splitIds(grantColors),
					revokeColors: splitIds(revokeColors)
				})
			});
			const result = await response.json().catch(() => null);
			if (!response.ok) {
				toast.error(result?.message || 'Failed to update user');
				return;
			}

			const updatedUsername = textDraft.username.trim().toLowerCase();
			const usernameChanged = updatedUsername !== username;
			if (!usernameChanged) await onSuccess?.();
			toast.success(`Updated @${username}`);
			open = false;
			if (usernameChanged) {
				await goto(`/user/${encodeURIComponent(updatedUsername)}`, { invalidateAll: true });
			}
		} catch {
			toast.error('Failed to update user');
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
		<Dialog.Header>
			<Dialog.Title>Manage @{username}</Dialog.Title>
			<Dialog.Description>
				Edit the account profile, balances, badges, gameplay records, achievements, and cosmetics.
			</Dialog.Description>
		</Dialog.Header>

		{#if loading}
			<p class="text-muted-foreground py-8 text-center">Loading user details...</p>
		{:else if loadedUserId === userId}
			<form
				class="space-y-6"
				onsubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<div class="bg-muted/60 flex flex-wrap gap-1 rounded-lg p-1" aria-label="Account settings">
					{#each panels as tab (tab)}
						<Button type="button" variant={panel === tab ? 'default' : 'ghost'} size="sm" aria-pressed={panel === tab} onclick={() => (panel = tab)}>{tab}</Button>
					{/each}
				</div>
				{#if panel === 'Profile'}
				<section class="space-y-3">
					<h3 class="font-semibold">Profile and account</h3>
					<div class="grid gap-3 sm:grid-cols-2">
						{#each profileFields as field}
							<div class={`space-y-1 ${field.multiline ? 'sm:col-span-2' : ''}`}>
								<label for={`admin-user-${field.key}`} class="text-sm font-medium">{field.label}</label>
								{#if field.multiline}
									<textarea
										id={`admin-user-${field.key}`}
										class="border-input bg-background ring-offset-background focus-visible:ring-ring min-h-20 w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2"
										bind:value={textDraft[field.key]}
										disabled={saving}
									></textarea>
								{:else}
									<input
										id={`admin-user-${field.key}`}
										class="border-input bg-background ring-offset-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2"
										bind:value={textDraft[field.key]}
										disabled={saving}
									/>
								{/if}
							</div>
						{/each}
					</div>
				</section>

				{:else if panel === 'Balances'}
				<section class="space-y-3">
					<h3 class="font-semibold">Balances and gameplay records</h3>
					<div class="grid gap-3 sm:grid-cols-2">
						{#each numberFields as field}
							<div class="space-y-1">
								<label for={`admin-user-${field.key}`} class="text-sm font-medium">{field.label}</label>
								<input
									id={`admin-user-${field.key}`}
									type={field.date ? 'datetime-local' : 'text'}
									inputmode={field.integer ? 'numeric' : 'decimal'}
									class="border-input bg-background ring-offset-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2"
									bind:value={textDraft[field.key]}
									disabled={saving}
								/>
							</div>
						{/each}
					</div>
				</section>

				{:else if panel === 'Access'}
				<section class="space-y-3">
					<h3 class="font-semibold">Roles and badges</h3>
					<div class="grid gap-2 sm:grid-cols-2">
						{#each booleanFields as field}
							<label class="flex items-center gap-2 text-sm">
								<input
									type="checkbox"
									checked={booleanDraft[field.key]}
									onchange={(event) => (booleanDraft[field.key] = event.currentTarget.checked)}
									disabled={saving}
								/>
								{field.label}
							</label>
						{/each}
					</div>
				</section>

				{:else}
				<section class="space-y-3">
					<h3 class="font-semibold">Custom badges</h3>
					<div class="space-y-2 rounded-lg border p-3">
						{#if badgeCatalog.length}
							<div class="flex flex-wrap items-center gap-2">
								<select aria-label="Choose a badge" bind:value={selectedBadge} class="bg-background min-w-44 flex-1 rounded-md border p-2 text-sm">
									<option value={0} disabled>Choose a badge</option>
									{#each badgeCatalog as badge (badge.id)}
										<option value={badge.id}>{badge.name}{assignedBadges.includes(badge.id) ? ' · assigned' : ''}</option>
									{/each}
								</select>
								{#if chosenBadge}
									{@const assigned = assignedBadges.includes(chosenBadge.id)}
									<Button type="button" variant="outline" size="sm" disabled={assigningBadge || saving} onclick={() => setBadge(selectedBadge, !assigned)}>{assigned ? 'Remove' : 'Assign'}</Button>
								{/if}
							</div>
							{#if chosenBadge}<BadgeMark badge={chosenBadge} />{/if}
						{:else}
							<p class="text-muted-foreground text-sm">No custom badges yet.</p>
						{/if}
						<a href="/admin/badges" class="text-primary block text-sm underline">Open badge catalog</a>
					</div>
				</section>
				<section class="space-y-3">
					<h3 class="font-semibold">Grant or revoke rewards</h3>
					<p class="text-muted-foreground text-xs">
						Enter comma-separated achievement IDs or name-color keys. Valid IDs and color keys are
						checked by the server.
					</p>
					<p class="text-muted-foreground break-words text-xs">
						Owned achievements:
						{ownedAchievements.length
							? ownedAchievements
									.map((id) => ACHIEVEMENTS.find((achievement) => achievement.id === id)?.name ?? id)
									.join(', ')
							: 'none'}
					</p>
					<p class="text-muted-foreground break-words text-xs">
						Owned name colors: {ownedColors.length ? ownedColors.join(', ') : 'none'}
					</p>
					<div class="grid gap-3 sm:grid-cols-2">
						{#each [
							['grantAchievements', 'Grant achievements'],
							['revokeAchievements', 'Revoke achievements'],
							['grantColors', 'Grant name colors'],
							['revokeColors', 'Revoke name colors']
						] as [key, label]}
							<div class="space-y-1">
								<label for={`admin-user-${key}`} class="text-sm font-medium">{label}</label>
								<input
									id={`admin-user-${key}`}
									class="border-input bg-background ring-offset-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2"
									list={key.includes('Achievements')
										? 'admin-achievement-ids'
										: 'admin-name-color-keys'}
									value={key === 'grantAchievements'
										? grantAchievements
										: key === 'revokeAchievements'
											? revokeAchievements
											: key === 'grantColors'
												? grantColors
												: revokeColors}
									oninput={(event) => {
										const value = event.currentTarget.value;
										if (key === 'grantAchievements') grantAchievements = value;
										else if (key === 'revokeAchievements') revokeAchievements = value;
										else if (key === 'grantColors') grantColors = value;
										else revokeColors = value;
									}}
									disabled={saving}
								/>
							</div>
						{/each}
					</div>
					<datalist id="admin-achievement-ids">
						{#each ACHIEVEMENTS as achievement}
							<option value={achievement.id}>{achievement.name}</option>
						{/each}
					</datalist>
					<datalist id="admin-name-color-keys">
						{#each NAME_COLOR_CATALOG as color}
							<option value={color.key}>{color.label}</option>
						{/each}
					</datalist>
				</section>
				{/if}

				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
					<Button type="submit" disabled={saving || loading}>
						{saving ? 'Saving...' : 'Save user changes'}
					</Button>
				</Dialog.Footer>
			</form>
		{:else}
			<p class="text-muted-foreground py-8 text-center">User details could not be loaded.</p>
		{/if}
	</Dialog.Content>
</Dialog.Root>
