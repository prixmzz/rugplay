<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import confetti from 'canvas-confetti';
	import { toast } from 'svelte-sonner';
	import { BadgeCheck, Box, Crown, Frame, Gem, Gift, Inbox, PackageOpen, Palette, Sparkles, ShoppingBag } from 'lucide-svelte';
	import * as Card from '$lib/components/ui/card';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { Input } from '$lib/components/ui/input';
	import SignInConfirmDialog from '$lib/components/self/SignInConfirmDialog.svelte';
	import SEO from '$lib/components/self/SEO.svelte';
	import { USER_DATA } from '$lib/stores/user-data';
	import { GEMS_BALANCE } from '$lib/stores/gems';
	import { fetchPortfolioSummary } from '$lib/stores/portfolio-data';
	import { observeRealtime } from '$lib/stores/websocket';
	import { formatValue, playSound, showConfetti } from '$lib/utils';
	import { haptic } from '$lib/stores/haptics';
	import { CRATE_TIERS, COSMETIC_CATALOG, MAX_CRATE_BATCH, NAME_COLOR_CATALOG, RARITY_CLASS, RARITY_LABEL, SHOP_ITEM_LABEL } from '$lib/data/shop-catalog';
	import type { CrateReward, CrateTier, CrateTierId, Rarity, ShopItemType } from '$lib/data/shop-catalog';

	const crateIcons = { standard: Box, premium: Gift, legendary: Gem, mythic: Crown, titles: BadgeCheck, frames: Frame, aurora: Sparkles } satisfies Record<CrateTierId, typeof Box>;
	const tiers = Object.values(CRATE_TIERS).sort((a, b) => a.cost - b.cost);
	const rarityOrder: Rarity[] = ['uncommon', 'rare', 'epic', 'legendary'];
	type GiftRecipient = { id: number; name: string; username: string };
	type IncomingGift = { id: string; tier: CrateTierId; quantity: number; createdAt: string; sender: Pick<GiftRecipient, 'name' | 'username'> | null };
	let panel = $state<'crates' | 'wardrobe' | 'gifts'>('crates');
	let mode = $state<'open' | 'send' | 'receive'>('open');
	let gifts = $state<IncomingGift[]>([]);
	let giftStatus = $state<'loading' | 'ready' | 'error'>('loading');
	let incoming = $state<IncomingGift | null>(null);
	let recipient = $state<GiftRecipient | null>(null);
	let recipientQuery = $state('');
	let recipientMatches = $state<GiftRecipient[]>([]);
	let searchingRecipients = $state(false);
	let giftSent = $state(false);
	let giftRequest = $state<{ draft: string; id: string }>();
	let giftVersion = 0;
	let itemType = $state<ShopItemType>('namecolor');
	let owned = $state<string[]>([]);
	let equipped = $state<Partial<Record<ShopItemType, string | null>>>({});
	let selected = $state<CrateTier | null>(null);
	let count = $state(1);
	let rewards = $state<CrateReward[]>([]);
	let totalCash = $state('0');
	let open = $state(false);
	let signIn = $state(false);
	let busy = $state(false);
	let revision = 0;
	let wardrobe = $derived.by(() => {
		const catalog = itemType === 'namecolor' ? NAME_COLOR_CATALOG : COSMETIC_CATALOG.filter(item => item.type === itemType);
		const isOwned = (key: string) => Number(owned.includes(`${itemType}:${key}`));
		return [...catalog].sort((a, b) => isOwned(b.key) - isOwned(a.key)
			|| rarityOrder.indexOf(a.rarity) - rarityOrder.indexOf(b.rarity)
			|| a.label.localeCompare(b.label));
	});
	let cost = $derived((selected?.cost ?? 0) * Number(count));
	let canAfford = $derived($GEMS_BALANCE !== null && cost <= $GEMS_BALANCE);
	let giftDraft = $derived(`${$USER_DATA?.id}:${recipient?.id}:${selected?.id}:${count}`);
	let canSendGift = $derived(!!recipient && (canAfford || giftRequest?.draft === giftDraft));

	$effect(() => {
		if (page.url.searchParams.get('tab') === 'gifts') panel = 'gifts';
	});

	$effect(() => {
		const query = recipientQuery.trim();
		const ownId = Number($USER_DATA?.id);
		recipientMatches = [];
		const shouldSearch = open && mode === 'send' && !recipient && query.length >= 2;
		searchingRecipients = shouldSearch;
		if (!shouldSearch) return;
		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const response = await fetch(`/api/users/search?players=true&q=${encodeURIComponent(query)}`, {
					signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)])
				});
				if (!response.ok) return;
				const data = await response.json();
				if (!controller.signal.aborted) recipientMatches = data.results.filter((player: GiftRecipient) => player.id !== ownId);
			} catch {
				// A new search supersedes any pending result.
			} finally {
				if (!controller.signal.aborted) searchingRecipients = false;
			}
		}, 220);
		return () => { clearTimeout(timer); controller.abort(); };
	});

	async function loadInventory() {
		if (!$USER_DATA || busy) return;
		const account = $USER_DATA.id;
		const version = ++revision;
		const response = await fetch('/api/shop/inventory', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
		if (!response.ok) return;
		const data = await response.json();
		if (version !== revision || account !== $USER_DATA?.id) return;
		owned = data.items.map((item: { itemType: string; itemKey: string }) => `${item.itemType}:${item.itemKey}`);
		equipped = data.equipped;
		GEMS_BALANCE.set(data.gems);
	}

	async function loadGifts() {
		const account = $USER_DATA?.id;
		if (!account || busy) return;
		const version = ++giftVersion;
		try {
			const response = await fetch('/api/shop/gifts', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
			if (!response.ok) throw new Error();
			const data = await response.json();
			if (version !== giftVersion || account !== $USER_DATA?.id) return;
			gifts = data.gifts;
			giftStatus = 'ready';
		} catch {
			if (version === giftVersion && account === $USER_DATA?.id) giftStatus = 'error';
		}
	}

	onMount(() => {
		void loadInventory().catch(() => toast.error('Could not load inventory'));
		void loadGifts();
		return observeRealtime(() => Promise.all([loadInventory(), loadGifts()]), { account: true });
	});

	function selectCrate(tier: CrateTier, action: 'open' | 'send' | 'receive' = 'open', gift: IncomingGift | null = null) {
		if (busy) return;
		if (!$USER_DATA) { signIn = true; return; }
		selected = tier;
		mode = action;
		incoming = gift;
		recipient = null;
		recipientQuery = '';
		giftSent = false;
		rewards = [];
		count = gift?.quantity ?? 1;
		open = true;
	}

	async function openCrates() {
		const userId = $USER_DATA?.id;
		const gift = incoming;
		if (!userId || busy || !selected || (!gift && !canAfford)) return;
		busy = true;
		revision++;
		giftVersion++;
		try {
			const endpoint = gift ? `/api/shop/gifts/${gift.id}/open` : '/api/shop/crate';
			const response = await fetch(endpoint, {
				method: 'POST', headers: { 'Content-Type': 'application/json' },
				body: gift ? undefined : JSON.stringify({ tier: selected.id, count })
			});
			const result = await response.json();
			if (!response.ok) throw new Error(result.message || result.error || 'Could not open crates');
			if ($USER_DATA?.id !== userId) return;
			rewards = result.rewards;
			totalCash = result.totalCash;
			GEMS_BALANCE.set(result.newGems);
			if (gift) gifts = gifts.filter(item => item.id !== gift.id);
			playSound('chest_end');
			haptic.trigger('success');
			if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && rewards.some(reward => reward.itemLabel && reward.colorRarity === 'legendary')) {
				showConfetti(confetti);
			}
			void fetchPortfolioSummary();
		} catch (error) { toast.error((error as Error).message); }
		finally {
			busy = false;
			void loadInventory().catch(() => {});
			if (gift) void loadGifts();
		}
	}

	async function sendGift() {
		const senderId = $USER_DATA?.id;
		if (!senderId || !selected || !recipient || busy || !canSendGift) return;
		const draft = giftDraft;
		if (giftRequest?.draft !== draft) giftRequest = { draft, id: crypto.randomUUID() };
		busy = true;
		revision++;
		try {
			const response = await fetch('/api/shop/gifts', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id: giftRequest.id, tier: selected.id, count, recipientId: recipient.id })
			});
			const result = await response.json();
			if (!response.ok) {
				if (response.status < 500 && response.status !== 429) giftRequest = undefined;
				throw new Error(result.message || result.error || 'Could not send gift');
			}
			giftRequest = undefined;
			if ($USER_DATA?.id !== senderId) return;
			GEMS_BALANCE.set(result.newGems);
			giftSent = true;
			haptic.trigger('success');
		} catch (error) {
			toast.error((error as Error).message);
		} finally {
			busy = false;
			void loadInventory().catch(() => {});
		}
	}

	async function equip(key: string) {
		if (busy) return;
		const type = itemType;
		const itemKey = equipped[type] === key ? null : key;
		busy = true;
		revision++;
		try {
			const response = await fetch('/api/shop/equip', {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemType: type, itemKey })
			});
			if (!response.ok) throw new Error('Could not equip item');
			equipped = { ...equipped, [type]: itemKey };
			if (type === 'namecolor') USER_DATA.update(account => account ? { ...account, nameColor: itemKey } : account);
			toast.success(itemKey ? 'Equipped' : 'Unequipped');
		} catch (error) { toast.error((error as Error).message); }
		finally { busy = false; }
	}
</script>

<SEO title="Shop - Rugplay" description="Open or gift crates and collect colors, titles, and avatar frames." />
<SignInConfirmDialog bind:open={signIn} />

<div class="container mx-auto max-w-6xl space-y-5 py-6 sm:px-6">
	<header class="bg-primary/5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5">
		<div><h1 class="flex items-center gap-2 text-3xl font-bold"><ShoppingBag class="size-7" /> Shop</h1><p class="text-muted-foreground mt-1">Open crates and build a look that carries across the site.</p></div>
		<Badge variant="secondary" class="gap-1.5 px-3 py-2"><Gem class="size-4 text-purple-500" /> {$GEMS_BALANCE?.toLocaleString() ?? '—'} gems</Badge>
	</header>
	<div class="flex flex-wrap gap-2" role="group" aria-label="Shop sections">
		<Button variant={panel === 'crates' ? 'default' : 'outline'} onclick={() => panel = 'crates'}><PackageOpen class="size-4" /> Crates</Button>
		<Button variant={panel === 'wardrobe' ? 'default' : 'outline'} onclick={() => panel = 'wardrobe'}><Palette class="size-4" /> Wardrobe</Button>
		<Button variant={panel === 'gifts' ? 'default' : 'outline'} onclick={() => panel = 'gifts'}><Gift class="size-4" /> Gifts {#if gifts.length}<Badge variant="secondary">{gifts.length}</Badge>{/if}</Button>
	</div>
	{#if panel === 'crates'}
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each tiers as tier (tier.id)}
				{@const Icon = crateIcons[tier.id]}
				<Card.Root class="overflow-hidden">
					<Card.Header class="flex items-center gap-3"><div class="rounded-xl border p-3" style={`background: ${tier.accent}18; color: ${tier.accent}`}><Icon class="size-7" /></div><div><Card.Title>{tier.label}</Card.Title><Card.Description>{tier.description}</Card.Description></div></Card.Header>
					<Card.Content class="flex gap-2">
						<Button variant="outline" class="min-w-0 flex-1 justify-between" onclick={() => selectCrate(tier)}><span>Open</span><span class="flex items-center gap-1 font-mono"><Gem class="size-3.5" />{tier.cost.toLocaleString()}</span></Button>
						{#if !$USER_DATA?.isBot}<Button variant="ghost" title={`Gift ${tier.label}`} aria-label={`Gift ${tier.label}`} onclick={() => selectCrate(tier, 'send')}><Gift class="size-4" /> Gift</Button>{/if}
					</Card.Content>
				</Card.Root>
			{/each}
		</div>
	{:else if panel === 'wardrobe'}
		<div class="flex justify-between gap-2"><h2 class="text-xl font-semibold">Your collection</h2><select aria-label="Cosmetic type" bind:value={itemType} class="bg-background rounded-md border p-2 text-sm"><option value="namecolor">Name colors</option><option value="profiletitle">Profile titles</option><option value="avatarframe">Avatar frames</option></select></div>
		<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
			{#each wardrobe as item (item.key)}
				{@const unlocked = owned.includes(`${itemType}:${item.key}`)}
				<Card.Root class="gap-3 py-4 {unlocked ? '' : 'opacity-65'}">
					<Card.Content class="flex items-center justify-between gap-2">
						<div><p class="rounded-md px-1 font-medium {item.classes}" style={item.style ?? ''}>{item.label}</p><p class="mt-1 text-xs {RARITY_CLASS[item.rarity]}">{RARITY_LABEL[item.rarity]}</p></div>
						{#if unlocked}<Button variant="outline" size="sm" disabled={busy} onclick={() => equip(item.key)}>{equipped[itemType] === item.key ? 'Unequip' : 'Equip'}</Button>{:else}<Badge variant="secondary">Locked</Badge>{/if}
					</Card.Content>
				</Card.Root>
			{/each}
		</div>
	{:else}
		<Card.Root>
			<Card.Header><Card.Title class="flex items-center gap-2"><Inbox class="size-5" /> Gift inbox</Card.Title><Card.Description>Crates sent by other players. Opening a gift costs no gems.</Card.Description></Card.Header>
			<Card.Content class="space-y-2">
				{#if !$USER_DATA}
					<Button onclick={() => signIn = true}>Sign in to view gifts</Button>
				{:else if giftStatus === 'loading'}
					<p class="text-muted-foreground text-sm">Loading your gifts…</p>
				{:else if giftStatus === 'error'}
					<Button variant="outline" onclick={loadGifts}>Retry loading gifts</Button>
				{:else}
					{#each gifts as gift (gift.id)}
						{@const tier = CRATE_TIERS[gift.tier]}
						<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
							<div class="flex items-center gap-3">
								<Gift class="text-primary size-5 shrink-0" />
								<div><p class="font-medium">{gift.quantity} × {tier?.label ?? 'Crate'}</p>
									<p class="text-muted-foreground text-sm">From {#if gift.sender}<a class="hover:underline" href={`/user/${encodeURIComponent(gift.sender.username)}`}>@{gift.sender.username}</a>{:else}a former player{/if}</p></div>
							</div>
							<Button size="sm" disabled={!tier || busy} onclick={() => selectCrate(tier, 'receive', gift)}><PackageOpen class="size-4" /> Open gift</Button>
						</div>
					{:else}
						<p class="text-muted-foreground rounded-lg border border-dashed p-5 text-center text-sm">No unopened gifts yet.</p>
					{/each}
				{/if}
			</Card.Content>
		</Card.Root>
	{/if}
</div>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto">
		<Dialog.Header>
			<Dialog.Title>{mode === 'send' ? 'Gift ' : ''}{selected?.label ?? 'Crates'}</Dialog.Title>
			<Dialog.Description>{incoming ? `A gift from ${incoming.sender?.name ?? 'a former player'}.` : selected?.description}</Dialog.Description>
		</Dialog.Header>
		{#if giftSent}
			<p class="bg-primary/10 rounded-lg p-3 text-sm" role="status">Gift sent to @{recipient?.username}. They can open it in their gift inbox.</p>
			<Dialog.Footer><Button onclick={() => open = false}>Done</Button></Dialog.Footer>
		{:else if rewards.length}
			<div class="motion-safe:animate-in motion-safe:fade-in space-y-2">
				<div class="bg-primary/10 flex items-center gap-3 rounded-lg p-3">
					<PackageOpen class="text-primary size-6" />
					<p class="text-sm font-medium">{rewards.length} opened · {formatValue(totalCash)} cash earned</p>
				</div>
				{#each rewards as reward}
					<div class="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
						<span>{reward.itemLabel ?? (reward.alreadyOwned ? 'Cash consolation' : 'Cash drop')}
							{#if reward.itemLabel && reward.itemType && reward.colorRarity}
								<small class="block {RARITY_CLASS[reward.colorRarity]}">{RARITY_LABEL[reward.colorRarity]} · {SHOP_ITEM_LABEL[reward.itemType]}</small>
							{/if}
						</span>
						<span class="font-mono text-green-500">+{formatValue(reward.cashAmount)}</span>
					</div>
				{/each}
			</div>
			<Dialog.Footer><Button variant="outline" onclick={() => open = false}>Done</Button>{#if !incoming}<Button onclick={() => rewards = []}>Open again</Button>{/if}</Dialog.Footer>
		{:else if selected}
			{#if mode === 'send'}
				{#if recipient}
					<div class="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm"><span>To <strong>@{recipient.username}</strong></span><Button variant="ghost" size="sm" disabled={busy} onclick={() => { recipient = null; recipientQuery = ''; }}>Change</Button></div>
				{:else}
					<div class="space-y-2">
						<label for="gift-recipient" class="text-sm font-medium">Gift recipient</label>
						<Input id="gift-recipient" placeholder="Search by name or @username" bind:value={recipientQuery} maxlength={50} />
						{#if searchingRecipients}<p class="text-muted-foreground text-xs">Searching players…</p>
						{:else if recipientMatches.length}
							<ul class="divide-y rounded-md border">
								{#each recipientMatches as player (player.id)}
									<li><button type="button" class="hover:bg-muted block w-full rounded px-3 py-2 text-left text-sm" onclick={() => recipient = player}>{player.name} <span class="text-muted-foreground">@{player.username}</span></button></li>
								{/each}
							</ul>
						{:else if recipientQuery.trim().length >= 2}<p class="text-muted-foreground text-xs">No matching players.</p>{/if}
					</div>
				{/if}
			{/if}
			{#if incoming}
				<p class="text-sm">{count} {count === 1 ? 'crate' : 'crates'} · no gem charge</p>
			{:else}
				<label class="space-y-1 text-sm">Quantity<select class="bg-background w-full rounded-md border p-2" bind:value={count} disabled={busy}>{#each Array.from({length:MAX_CRATE_BATCH}, (_, i) => i + 1) as amount}<option value={amount}>{amount} {amount === 1 ? 'crate' : 'crates'}</option>{/each}</select></label>
			{/if}
			<details class="rounded-lg border p-3 text-sm"><summary class="cursor-pointer font-medium">Reward odds</summary><ul class="text-muted-foreground mt-2 space-y-1">{#each selected.rewards as reward}<li class="flex justify-between gap-3"><span>{reward.label}</span><span>{reward.weight}%</span></li>{/each}</ul></details>
			<Dialog.Footer>
				<Button variant="outline" onclick={() => open = false} disabled={busy}>Cancel</Button>
				{#if mode === 'send'}
					<Button onclick={sendGift} disabled={busy || !canSendGift}><Gift class="size-4" /> {busy ? 'Sending…' : `Send for ${cost.toLocaleString()} gems`}</Button>
				{:else}
					<Button onclick={openCrates} disabled={busy || (!incoming && !canAfford)}><PackageOpen class="size-4" /> {busy ? 'Opening…' : incoming ? 'Open gift' : `Open for ${cost.toLocaleString()} gems`}</Button>
				{/if}
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
