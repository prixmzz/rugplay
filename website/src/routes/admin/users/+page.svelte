<script lang="ts">
	import { onMount } from 'svelte';
	import * as Card from '$lib/components/ui/card';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Textarea } from '$lib/components/ui/textarea';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { LegalHammerIcon, UserCheck01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
	import { toast } from 'svelte-sonner';
	import { invalidateAll } from '$app/navigation';
	import AdminUserManageDialog from '$lib/components/self/AdminUserManageDialog.svelte';

	let { data } = $props();
	let selectedUser = $state<{ id: number; username: string } | null>(null);
	let manageOpen = $state(false);

	interface BannedUser {
		id: number;
		name: string;
		username: string;
		banReason: string;
	}

	let bannedUsers = $state<BannedUser[]>([]);
	let loading = $state(true);
	let actionLoading = $state(false);
	let banDialogOpen = $state(false);
	let usernameToAction = $state('');
	let banReason = $state('');

	async function loadBannedUsers() {
		loading = true;
		try {
			const response = await fetch('/api/admin/users/banned-list');
			if (response.ok) {
				bannedUsers = await response.json();
			}
		} catch (e) {
			toast.error('Failed to load banned users');
		} finally {
			loading = false;
		}
	}

	async function banUser() {
		if (!usernameToAction.trim() || !banReason.trim()) return;

		actionLoading = true;
		try {
			const response = await fetch('/api/admin/users/ban', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ username: usernameToAction.trim(), reason: banReason.trim() })
			});

			if (response.ok) {
				toast.success('User banned successfully');
				await loadBannedUsers();
				banDialogOpen = false;
				usernameToAction = '';
				banReason = '';
			} else {
				const error = await response.json();
				toast.error(error.message || 'Failed to ban user');
			}
		} catch (e) {
			toast.error('Failed to ban user');
		} finally {
			actionLoading = false;
		}
	}

	async function unbanUser(userId: number) {
		actionLoading = true;
		try {
			const response = await fetch('/api/admin/users/unban', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ userId })
			});

			if (response.ok) {
				toast.success('User unbanned successfully');
				await loadBannedUsers();
			} else {
				const error = await response.json();
				toast.error(error.message || 'Failed to unban user');
			}
		} catch (e) {
			toast.error('Failed to unban user');
		} finally {
			actionLoading = false;
		}
	}

	function openBanDialog() {
		usernameToAction = '';
		banReason = '';
		banDialogOpen = true;
	}

	onMount(() => {
		loadBannedUsers();
	});
</script>

<div class="space-y-4">
	<Card.Root>
		<Card.Header><Card.Title>Find and manage users</Card.Title><Card.Description>Search by name or username, then open the account editor.</Card.Description></Card.Header>
		<Card.Content class="space-y-3">
			<form method="GET" action="/admin/users" class="flex gap-2">
				<Input name="q" value={data.search} placeholder="Name or username" aria-label="Find a user" />
				<Button type="submit">Search</Button>
			</form>
			<div class="divide-y">
				{#each data.users as account (account.id)}
					<div class="flex items-center justify-between gap-3 py-2">
						<div class="min-w-0">
							<a href={`/user/${encodeURIComponent(account.username)}`} class="block truncate text-sm font-medium hover:underline">{account.name}</a>
							<p class="text-muted-foreground truncate text-xs">@{account.username}{account.isBot ? ' · Bot' : ''}{account.isBanned ? ' · Banned' : ''}</p>
						</div>
						<Button size="sm" variant="outline" onclick={() => { selectedUser = account; manageOpen = true; }}>Manage</Button>
					</div>
				{:else}
					<p class="text-muted-foreground py-3 text-sm">No matching users.</p>
				{/each}
			</div>
		</Card.Content>
	</Card.Root>
	<Card.Root>
		<Card.Header class="flex flex-row items-center justify-between">
			<Card.Title class="flex items-center gap-2">
				<HugeiconsIcon icon={LegalHammerIcon} class="h-5 w-5" />
				Banned Users ({bannedUsers.length})
			</Card.Title>
			<Button onclick={openBanDialog}>
				<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
				Ban User
			</Button>
		</Card.Header>
		<Card.Content>
			{#if loading}
				<div class="space-y-4">
					{#each Array(5) as _}
						<div class="flex items-center justify-between p-4 border rounded">
							<div class="space-y-2 flex-1">
								<Skeleton class="h-4 w-48" />
								<Skeleton class="h-3 w-32" />
								<Skeleton class="h-3 w-64" />
							</div>
							<Skeleton class="h-8 w-16" />
						</div>
					{/each}
				</div>
			{:else if bannedUsers.length === 0}
				<div class="text-center py-8">
					<p class="text-muted-foreground">No banned users found.</p>
				</div>
			{:else}
				<div class="space-y-4">
					{#each bannedUsers as user}
						<div class="flex items-center justify-between p-4 border rounded">
							<div class="space-y-1 flex-1">
								<div class="font-medium">{user.name}</div>
								<div class="text-sm text-muted-foreground">@{user.username}</div>
								<div class="text-sm">
									<span class="font-medium">Reason:</span> {user.banReason}
								</div>
							</div>
							<Button
								size="sm"
								variant="outline"
								onclick={() => unbanUser(user.id)}
								disabled={actionLoading}
							>
								<HugeiconsIcon icon={UserCheck01Icon} class="h-4 w-4" />
								Unban
							</Button>
						</div>
					{/each}
				</div>
			{/if}
		</Card.Content>
	</Card.Root>
</div>

{#if selectedUser}
	<AdminUserManageDialog bind:open={manageOpen} userId={selectedUser.id} username={selectedUser.username}
		onSuccess={async () => { await Promise.all([invalidateAll(), loadBannedUsers()]); }} />
{/if}

<Dialog.Root bind:open={banDialogOpen}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Ban User</Dialog.Title>
			<Dialog.Description>
				Enter the username and reason to ban a user.
			</Dialog.Description>
		</Dialog.Header>
		<div class="space-y-4">
			<div>
				<label for="username" class="block text-sm font-medium mb-2">Username</label>
				<Input
					id="username"
					bind:value={usernameToAction}
					placeholder="Enter username (without @)"
					required
				/>
			</div>
			<div>
				<label for="reason" class="block text-sm font-medium mb-2">Reason for ban</label>
				<Textarea
					id="reason"
					bind:value={banReason}
					placeholder="Enter the reason for banning this user..."
					required
				/>
			</div>
		</div>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => banDialogOpen = false}>Cancel</Button>
			<Button
				variant="destructive"
				onclick={banUser}
				disabled={!usernameToAction.trim() || !banReason.trim() || actionLoading}
			>
				Ban User
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
