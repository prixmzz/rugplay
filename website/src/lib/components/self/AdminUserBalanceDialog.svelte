<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { toast } from 'svelte-sonner';

	let {
		open = $bindable(false),
		userId,
		username,
		balance,
		onSuccess
	} = $props<{
		open?: boolean;
		userId: number;
		username: string;
		balance: number;
		onSuccess?: () => void | Promise<void>;
	}>();

	let action = $state<'add' | 'remove'>('add');
	let amount = $state('');
	let saving = $state(false);

	let isValidAmount = $derived(
		/^\d{1,22}(?:\.\d{1,8})?$/.test(amount) &&
			Number.isFinite(Number(amount)) &&
			Number(amount) > 0
	);

	async function adjustBalance() {
		if (!isValidAmount || saving) return;
		saving = true;

		try {
			const response = await fetch(`/api/admin/users/${userId}/balance`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action, amount })
			});
			const result = await response.json().catch(() => null);

			if (!response.ok) {
				toast.error(result?.message || 'Failed to adjust balance');
				return;
			}

			await onSuccess?.();
			toast.success(`${action === 'add' ? 'Added' : 'Removed'} balance for @${username}`);
			amount = '';
			open = false;
		} catch {
			toast.error('Failed to adjust balance');
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Manage @{username}</Dialog.Title>
			<Dialog.Description>
				Current balance: {balance.toLocaleString(undefined, { maximumFractionDigits: 8 })} BUSS.
			</Dialog.Description>
		</Dialog.Header>
		<form
			class="space-y-4"
			onsubmit={(event) => {
				event.preventDefault();
				void adjustBalance();
			}}
		>
			<div class="flex gap-2">
				<Button
					type="button"
					variant={action === 'add' ? 'default' : 'outline'}
					onclick={() => (action = 'add')}
				>
					Add
				</Button>
				<Button
					type="button"
					variant={action === 'remove' ? 'destructive' : 'outline'}
					onclick={() => (action = 'remove')}
				>
					Remove
				</Button>
			</div>
			<div class="space-y-2">
				<label for="admin-balance-amount" class="text-sm font-medium">Amount (BUSS)</label>
				<Input
					id="admin-balance-amount"
					type="text"
					inputmode="decimal"
					placeholder="0.00"
					bind:value={amount}
					disabled={saving}
					required
				/>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" variant={action === 'remove' ? 'destructive' : 'default'} disabled={!isValidAmount || saving}>
					{saving ? 'Saving...' : `${action === 'add' ? 'Add' : 'Remove'} balance`}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
