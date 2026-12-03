<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { goto } from '$app/navigation';
	import { toast } from 'svelte-sonner';

	interface CoinManageData {
		symbol: string;
		name: string;
		currentPrice: number;
		icon: string | null;
		isListed: boolean;
		isLocked: boolean;
		tradingUnlocksAt: string | Date | null;
		creatorId?: number | null;
		initialSupply?: number | string;
		circulatingSupply?: number | string;
		marketCap?: number | string;
		volume24h?: number | string;
		change24h?: number | string;
		poolCoinAmount?: number | string;
		poolBaseCurrencyAmount?: number | string;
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
	let symbol = $state('');
	let creatorId = $state('');
	let price = $state('');
	let initialSupply = $state('');
	let circulatingSupply = $state('');
	let marketCap = $state('');
	let volume24h = $state('');
	let change24h = $state('');
	let poolCoinAmount = $state('');
	let poolBaseCurrencyAmount = $state('');
	let iconKey = $state('');
	let tradingUnlocksAt = $state('');
	let isListed = $state(true);
	let isLocked = $state(false);
	let iconFile = $state<File | null>(null);
	let saving = $state(false);

	const quantityPattern = /^\d{1,22}(?:\.\d{1,8})?$/;
	const moneyPattern = /^\d{1,40}(?:\.\d{1,2})?$/;
	const changePattern = /^-?\d{1,10}(?:\.\d{1,4})?$/;
	let isValidPrice = $derived(
		!price.trim() ||
			(quantityPattern.test(price.trim()) &&
				Number.isFinite(Number(price)) &&
				Number(price) > 0)
	);
	let isValidName = $derived(
		name.trim().length >= 2 &&
			name.trim().length <= 255 &&
			!/[\u0000-\u001f]/.test(name.trim())
	);
	let isValidSymbol = $derived(/^[A-Z0-9]{2,10}$/.test(symbol.trim().toUpperCase()));
	let isValidFields = $derived(
		(quantityPattern.test(initialSupply.trim()) &&
			quantityPattern.test(circulatingSupply.trim()) &&
			moneyPattern.test(marketCap.trim()) &&
			moneyPattern.test(volume24h.trim()) &&
			changePattern.test(change24h.trim()) &&
			quantityPattern.test(poolCoinAmount.trim()) &&
			quantityPattern.test(poolBaseCurrencyAmount.trim()) &&
			(!creatorId.trim() || /^\d+$/.test(creatorId.trim())) &&
			iconKey.length <= 2048)
	);

	function formatLocalDateTime(value: string | Date | null): string {
		if (!value) return '';
		const date = new Date(value);
		if (!Number.isFinite(date.getTime())) return '';
		return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
			.toISOString()
			.slice(0, 16);
	}
	function formatNumeric(value: number | string | undefined, precision: number): string {
		if (value === undefined) return '0';
		const numeric = Number(value);
		return Number.isFinite(numeric) ? numeric.toFixed(precision) : String(value);
	}

	$effect(() => {
		if (open) {
			name = coin.name;
			symbol = coin.symbol;
			creatorId = coin.creatorId == null ? '' : String(coin.creatorId);
			price = '';
			initialSupply = formatNumeric(coin.initialSupply, 8);
			circulatingSupply = formatNumeric(coin.circulatingSupply, 8);
			marketCap = formatNumeric(coin.marketCap, 2);
			volume24h = formatNumeric(coin.volume24h, 2);
			change24h = formatNumeric(coin.change24h, 4);
			poolCoinAmount = formatNumeric(coin.poolCoinAmount, 8);
			poolBaseCurrencyAmount = formatNumeric(coin.poolBaseCurrencyAmount, 8);
			iconKey = coin.icon ?? '';
			tradingUnlocksAt = formatLocalDateTime(coin.tradingUnlocksAt);
			isListed = coin.isListed;
			isLocked = coin.isLocked;
			iconFile = null;
		}
	});

	async function save() {
		if (!isValidName || !isValidSymbol || !isValidPrice || !isValidFields || saving) return;
		saving = true;

		const formData = new FormData();
		formData.set('name', name.trim());
		formData.set('price', price.trim());
		formData.set('isListed', String(isListed));
		formData.set('lockAction', 'unchanged');
		formData.set('removeIcon', 'false');
		formData.set(
			'coinFields',
			JSON.stringify({
				symbol: symbol.trim().toUpperCase(),
				creatorId: creatorId.trim() || null,
				initialSupply: initialSupply.trim(),
				circulatingSupply: circulatingSupply.trim(),
				marketCap: marketCap.trim(),
				volume24h: volume24h.trim(),
				change24h: change24h.trim(),
				poolCoinAmount: poolCoinAmount.trim(),
				poolBaseCurrencyAmount: poolBaseCurrencyAmount.trim(),
				icon: iconFile ? coin.icon : iconKey.trim() || null,
				isLocked,
				tradingUnlocksAt: tradingUnlocksAt
					? new Date(tradingUnlocksAt).toISOString()
					: null
			})
		);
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

			const symbolChanged = symbol.toUpperCase() !== coin.symbol;
			if (!symbolChanged) await onSuccess?.();
			toast.success(`Updated *${symbol.toUpperCase()}`);
			open = false;
			if (symbolChanged) {
				await goto(`/coin/${encodeURIComponent(symbol.toUpperCase())}`, { invalidateAll: true });
			}
		} catch {
			toast.error('Failed to update coin');
		} finally {
			saving = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>Manage *{coin.symbol}</Dialog.Title>
			<Dialog.Description>
				Edit the coin identity, creator, icon, listing, liquidity, supply, price metrics, and trading
				lock. Symbol and reserve values are validated before saving.
			</Dialog.Description>
		</Dialog.Header>
		<form
			class="space-y-5"
			onsubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<section class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1">
					<label for="admin-coin-name" class="text-sm font-medium">Name</label>
					<Input id="admin-coin-name" bind:value={name} maxlength={255} disabled={saving} required />
				</div>
				<div class="space-y-1">
					<label for="admin-coin-symbol" class="text-sm font-medium">Symbol</label>
					<Input
						id="admin-coin-symbol"
						bind:value={symbol}
						maxlength={10}
						class="uppercase"
						disabled={saving}
						required
					/>
				</div>
				<div class="space-y-1 sm:col-span-2">
					<label for="admin-coin-creator" class="text-sm font-medium">Creator user ID</label>
					<Input id="admin-coin-creator" bind:value={creatorId} inputmode="numeric" disabled={saving} />
					<p class="text-muted-foreground text-xs">Leave blank to make the coin creatorless.</p>
				</div>
				<div class="space-y-1 sm:col-span-2">
					<label for="admin-coin-icon-key" class="text-sm font-medium">Icon key or URL</label>
					<Input id="admin-coin-icon-key" bind:value={iconKey} disabled={saving || !!iconFile} />
				</div>
			</section>

			<div class="space-y-1">
				<label for="admin-coin-price" class="text-sm font-medium">Set exact price (BUSS)</label>
				<Input
					id="admin-coin-price"
					type="text"
					inputmode="decimal"
					placeholder={`Current: ${coin.currentPrice}`}
					bind:value={price}
					disabled={saving}
				/>
				<p class="text-muted-foreground text-xs">
					Leave blank to keep the current price. Setting it recalculates the base reserve.
				</p>
			</div>

			<section class="grid gap-3 sm:grid-cols-2">
				{#each [
					['initialSupply', 'Initial supply', initialSupply],
					['circulatingSupply', 'Circulating supply', circulatingSupply],
					['marketCap', 'Market cap', marketCap],
					['volume24h', '24-hour volume', volume24h],
					['change24h', '24-hour change (%)', change24h],
					['poolCoinAmount', 'Coin reserve', poolCoinAmount],
					['poolBaseCurrencyAmount', 'BUSS reserve', poolBaseCurrencyAmount]
				] as [key, label, value]}
					<div class="space-y-1">
						<label for={`admin-coin-${key}`} class="text-sm font-medium">{label}</label>
						<Input
							id={`admin-coin-${key}`}
							type="text"
							inputmode="decimal"
							value={value}
							disabled={saving}
							oninput={(event) => {
								const next = event.currentTarget.value;
								if (key === 'initialSupply') initialSupply = next;
								else if (key === 'circulatingSupply') circulatingSupply = next;
								else if (key === 'marketCap') marketCap = next;
								else if (key === 'volume24h') volume24h = next;
								else if (key === 'change24h') change24h = next;
								else if (key === 'poolCoinAmount') poolCoinAmount = next;
								else poolBaseCurrencyAmount = next;
							}}
						/>
					</div>
				{/each}
			</section>

			<div class="space-y-2">
				<label for="admin-coin-icon" class="text-sm font-medium">Upload replacement icon</label>
				<input
					id="admin-coin-icon"
					type="file"
					accept="image/jpeg,image/png,image/gif,image/webp"
					class="text-muted-foreground block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium"
					disabled={saving}
					onchange={(event) => (iconFile = event.currentTarget.files?.[0] ?? null)}
				/>
				<p class="text-muted-foreground text-xs">JPEG, PNG, GIF, or WebP; maximum 1 MB.</p>
			</div>

			<section class="space-y-3">
				<label class="flex items-center gap-2 text-sm">
					<input type="checkbox" bind:checked={isListed} disabled={saving} />
					List this coin
				</label>
				<label class="flex items-center gap-2 text-sm">
					<input type="checkbox" bind:checked={isLocked} disabled={saving} />
					Lock trading
				</label>
				<div class="space-y-1">
					<label for="admin-coin-unlock-time" class="text-sm font-medium">
						Trading unlock time (optional)
					</label>
					<Input
						id="admin-coin-unlock-time"
						type="datetime-local"
						bind:value={tradingUnlocksAt}
						disabled={saving}
					/>
				</div>
			</section>

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button
					type="submit"
					disabled={!isValidName || !isValidSymbol || !isValidPrice || !isValidFields || saving}
				>
					{saving ? 'Saving...' : 'Save coin changes'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
