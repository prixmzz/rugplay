<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { toast } from 'svelte-sonner';

	interface CoinManageData {
		symbol: string;
		name: string;
		currentPrice: number;
		icon: string | null;
		isListed: boolean;
		isLocked: boolean;
		tradingUnlocksAt: string | Date | null;
	}

	let {
		open = $bindable(false),
		coin,
		onSuccess
	} = $props<{
		open?: boolean;
		coin: CoinManageData;
		onSuccess?: () => void | Promise<void>;
	}>();

	let name = $state('');
	let price = $state('');
	let isListed = $state(true);
	let lockAction = $state<'unchanged' | 'lock' | 'unlock'>('unchanged');
	let iconFile = $state<File | null>(null);
	let removeIcon = $state(false);
	let saving = $state(false);

	let isValidPrice = $derived(
		!price.trim() ||
			(/^\d{1,22}(?:\.\d{1,8})?$/.test(price.trim()) &&
				Number.isFinite(Number(price)) &&
				Number(price) > 0)
	);
	let isValidName = $derived(
		name.trim().length >= 2 && name.trim().length <= 255 && /^[a-zA-Z0-9]+$/.test(name.trim())
	);
	let currentLockState = $derived(
		coin.isLocked
			? coin.tradingUnlocksAt
				? `Locked until ${new Date(coin.tradingUnlocksAt).toLocaleString()}`
				: 'Locked indefinitely'
			: 'Unlocked'
	);

	$effect(() => {
		if (open) {
			name = coin.name;
			price = '';
			isListed = coin.isListed;
			lockAction = 'unchanged';
			iconFile = null;
			removeIcon = false;
		}
	});

	async function save() {
		if (!isValidName || !isValidPrice || saving) return;
		saving = true;

		const formData = new FormData();
		formData.set('name', name.trim());
		formData.set('price', price.trim());
		formData.set('isListed', String(isListed));
		formData.set('lockAction', lockAction);
		formData.set('removeIcon', String(removeIcon));
		if (iconFile) formData.set('icon', iconFile);

		try {
			const response = await fetch(`/api/admin/coins/${encodeURIComponent(coin.symbol)}`, {
				method: 'PATCH',
				body: formData
			});
			const result = await response.json().catch(() => null);

			if (!response.ok) {
				toast.error(result?.message || 'Failed to update coin');
				return;
			}

			await onSuccess?.();
			toast.success(`Updated *${coin.symbol}`);
			open = false;
		} catch {
			toast.error('Failed to update coin');
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Manage *{coin.symbol}</Dialog.Title>
			<Dialog.Description>
				Edit coin details, listing status, trading access, or set an exact price.
			</Dialog.Description>
		</Dialog.Header>
		<form
			class="space-y-4"
			onsubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<div class="space-y-2">
				<label for="admin-coin-name" class="text-sm font-medium">Name</label>
				<Input id="admin-coin-name" bind:value={name} maxlength={255} disabled={saving} required />
			</div>
			<div class="space-y-2">
				<label for="admin-coin-price" class="text-sm font-medium">Exact price (BUSS)</label>
				<Input
					id="admin-coin-price"
					type="text"
					inputmode="decimal"
					placeholder={`Current: ${coin.currentPrice}`}
					bind:value={price}
					disabled={saving}
				/>
				<p class="text-muted-foreground text-xs">
					Leave blank to keep the price. Setting it adjusts the base reserve while preserving the coin reserve.
				</p>
			</div>
			<div class="space-y-2">
				<label for="admin-coin-icon" class="text-sm font-medium">Replace icon</label>
				<input
					id="admin-coin-icon"
					type="file"
					accept="image/jpeg,image/png,image/gif,image/webp"
					class="text-muted-foreground block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium"
					disabled={saving}
					onchange={(event) => {
						iconFile = event.currentTarget.files?.[0] ?? null;
						if (iconFile) removeIcon = false;
					}}
				/>
				<p class="text-muted-foreground text-xs">JPEG, PNG, GIF, or WebP; maximum 1 MB.</p>
			</div>
			<label class="flex items-center gap-2 text-sm">
				<input type="checkbox" bind:checked={removeIcon} disabled={saving || !coin.icon || !!iconFile} />
				Remove current icon
			</label>
			<label class="flex items-center gap-2 text-sm">
				<input type="checkbox" bind:checked={isListed} disabled={saving} />
				List this coin
			</label>
			<div class="space-y-2">
				<label for="admin-coin-lock" class="text-sm font-medium">Trading lock</label>
				<p class="text-muted-foreground text-xs">Current status: {currentLockState}</p>
				<select
					id="admin-coin-lock"
					bind:value={lockAction}
					disabled={saving}
					class="border-input bg-background ring-offset-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
				>
					<option value="unchanged">Keep current status</option>
					<option value="lock">Lock indefinitely</option>
					<option value="unlock">Unlock now</option>
				</select>
				<p class="text-muted-foreground text-xs">Coin creators can still trade their own locked coins.</p>
			</div>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={!isValidName || !isValidPrice || saving}>
					{saving ? 'Saving...' : 'Save changes'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
