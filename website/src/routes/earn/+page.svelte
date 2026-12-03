<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Clock3, Gift, PiggyBank, Target, Wallet } from 'lucide-svelte';
	import * as Card from '$lib/components/ui/card';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import SignInConfirmDialog from '$lib/components/self/SignInConfirmDialog.svelte';
	import SEO from '$lib/components/self/SEO.svelte';
	import { USER_DATA } from '$lib/stores/user-data';
	import { fetchPortfolioSummary } from '$lib/stores/portfolio-data';
	import { observeRealtime } from '$lib/stores/websocket';
	import { formatValue } from '$lib/utils';
	interface Income {
		balance: string;
		savings: string;
		interest: string;
		allowance: string;
		dailyBonus: { trades: number; saved: boolean; eligible: boolean; claimed: boolean; amount: number };
	}
	let income = $state<Income | null>(null);
	let amount = $state('');
	let savingsOpen = $state(false);
	let savingsAction = $state<'deposit' | 'withdraw'>('deposit');
	let busy = $state(false);
	let signIn = $state(false);
	let loadError = $state(false);
	let loadVersion = 0;
	async function load() {
		const account = $USER_DATA;
		if (!account || account.isBot || busy) return;
		const version = ++loadVersion;
		loadError = false;
		try {
			const response = await fetch('/api/income', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
			if (!response.ok) throw new Error();
			const data = await response.json();
			if (version === loadVersion && account.id === $USER_DATA?.id) income = data;
		} catch { if (version === loadVersion) loadError = true; }
	}
	onMount(() => {
		void load();
		return observeRealtime(load, { account: true });
	});
	async function submit(action: 'deposit' | 'withdraw' | 'collect' | 'bonus') {
		if (busy) return;
		busy = true;
		loadVersion++;
		try {
			const response = await fetch('/api/income', {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, amount })
			});
			const result = await response.json();
			if (!response.ok) throw new Error(result.message || 'Could not update income');
			income = result;
			amount = '';
			savingsOpen = false;
			void fetchPortfolioSummary();
			toast.success(action === 'deposit' ? 'Savings deposited' : `${formatValue(result.received)} added to your wallet`);
		} catch (error) { toast.error((error as Error).message); }
		finally { busy = false; }
	}
</script>

<SEO title="Earn - Rugplay" description="Grow your wallet with allowance, savings, and daily goals." />
<SignInConfirmDialog bind:open={signIn} />
<div class="container mx-auto max-w-5xl space-y-5 py-6 sm:px-6">
	<header class="bg-primary/8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5">
		<div><p class="text-primary text-sm font-medium">Player income</p><h1 class="text-3xl font-bold">Earn</h1><p class="text-muted-foreground mt-1">Build a cash reserve and collect rewards for daily play.</p></div>
		{#if income}<div class="bg-background flex items-center gap-2 rounded-xl border p-3"><Wallet class="size-5" /><div><p class="text-muted-foreground text-xs">Spendable cash</p><p class="font-mono font-semibold">{formatValue(income.balance)}</p></div></div>{/if}
	</header>
	{#if !$USER_DATA}
		<Button onclick={() => (signIn = true)}>Sign in to earn</Button>
	{:else if $USER_DATA.isBot}
		<p class="text-muted-foreground">Passive income is available to player accounts.</p>
	{:else if loadError && !income}
		<Button variant="outline" onclick={load}>Retry loading income</Button>
	{:else if income}
		<Card.Root>
			<Card.Header><Card.Title class="flex items-center gap-2"><Target class="size-5" /> Daily bonus</Card.Title><Card.Description>Complete either goal to earn {formatValue(income.dailyBonus.amount)} once per UTC day.</Card.Description></Card.Header>
			<Card.Content class="space-y-3">
				<div class="grid gap-2 sm:grid-cols-2">
					<div class="rounded-lg border p-3"><p class="text-sm font-medium">Complete 3 trades of $10 or more</p><p class="text-muted-foreground text-xs">{income.dailyBonus.trades} / 3 trades today</p></div>
					<div class="rounded-lg border p-3"><p class="text-sm font-medium">Have $1,000 in savings</p><p class="text-muted-foreground text-xs">{income.dailyBonus.saved ? 'Goal complete' : `${formatValue(income.savings)} saved`}</p></div>
				</div>
				<Button disabled={busy || !income.dailyBonus.eligible || income.dailyBonus.claimed} onclick={() => submit('bonus')}><Gift class="size-4" /> {income.dailyBonus.claimed ? 'Collected today' : 'Collect daily bonus'}</Button>
			</Card.Content>
		</Card.Root>
		<div class="grid gap-4 md:grid-cols-2">
			<Card.Root>
				<Card.Header><Card.Title class="flex items-center gap-2"><Clock3 class="size-5" /> Offline allowance</Card.Title><Card.Description>$50 for each full hour, up to $1,200 between collections.</Card.Description></Card.Header>
				<Card.Content><p class="font-mono text-2xl font-semibold">{formatValue(income.allowance)}</p><p class="text-muted-foreground text-sm">Available to collect</p></Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header><Card.Title class="flex items-center gap-2"><PiggyBank class="size-5" /> Savings vault</Card.Title><Card.Description>Earn 0.2% daily on up to $100,000. Up to seven days of interest is credited between savings actions.</Card.Description></Card.Header>
				<Card.Content class="space-y-3"><p class="font-mono text-2xl font-semibold">{formatValue(income.savings)}</p><p class="text-muted-foreground text-sm">{formatValue(income.interest)} interest pending</p><Button variant="outline" onclick={() => { amount = ''; savingsOpen = true; }}>Manage savings</Button></Card.Content>
			</Card.Root>
		</div>
		<Button onclick={() => submit('collect')} disabled={busy || (Number(income.allowance) === 0 && Number(income.interest) === 0)}>Collect allowance and interest</Button>
	{:else}<p class="text-muted-foreground">Loading earnings…</p>{/if}
</div>

<Dialog.Root bind:open={savingsOpen}>
	<Dialog.Content>
		<Dialog.Header><Dialog.Title>Manage savings</Dialog.Title><Dialog.Description>Move cash between your trading wallet and savings.</Dialog.Description></Dialog.Header>
		<form class="space-y-4" onsubmit={event => { event.preventDefault(); void submit(savingsAction); }}>
			<select aria-label="Savings action" bind:value={savingsAction} class="bg-background w-full rounded-md border p-2">
				<option value="deposit">Deposit from wallet</option><option value="withdraw">Withdraw to wallet</option>
			</select>
			<label class="block space-y-1 text-sm">Amount<Input inputmode="decimal" placeholder="0.00" bind:value={amount} disabled={busy} /></label>
			<Dialog.Footer><Button type="submit" disabled={busy || !amount}>{savingsAction === 'deposit' ? 'Deposit' : 'Withdraw'}</Button></Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
