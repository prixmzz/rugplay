<script lang="ts">
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import * as Card from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import SignInConfirmDialog from '$lib/components/self/SignInConfirmDialog.svelte';
	import SEO from '$lib/components/self/SEO.svelte';
	import { USER_DATA } from '$lib/stores/user-data';
	import { fetchPortfolioSummary } from '$lib/stores/portfolio-data';
	import { formatValue } from '$lib/utils';
	let income = $state<{ balance: string; savings: string; interest: string; allowance: string } | null>(null);
	let amount = $state('');
	let busy = $state(false);
	let signIn = $state(false);
	let loadError = $state(false);
	async function load() {
		loadError = false;
		try {
			const response = await fetch('/api/income');
			if (!response.ok) throw new Error();
			income = await response.json();
		} catch { loadError = true; }
	}
	onMount(() => { if ($USER_DATA && !$USER_DATA.isBot) void load(); });
	async function submit(action: 'deposit' | 'withdraw' | 'collect') {
		if (busy) return;
		busy = true;
		try {
			const response = await fetch('/api/income', {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, amount })
			});
			const result = await response.json();
			if (!response.ok) throw new Error(result.message || 'Could not update income');
			income = result;
			amount = '';
			void fetchPortfolioSummary();
			toast.success(action === 'deposit' ? 'Savings deposited' : `${formatValue(result.received)} added to your wallet`);
		} catch (error) { toast.error((error as Error).message); }
		finally { busy = false; }
	}
</script>

<SEO title="Earn - Rugplay" description="Build your simulated wallet with an hourly allowance and savings interest." />
<SignInConfirmDialog bind:open={signIn} />
<div class="container mx-auto max-w-4xl space-y-5 py-6 sm:px-6">
	<header><h1 class="text-3xl font-bold">Earn</h1><p class="text-muted-foreground">Allowance and savings interest accrue while you’re away.</p></header>
	{#if !$USER_DATA}
		<Button onclick={() => (signIn = true)}>Sign in to earn</Button>
	{:else if $USER_DATA.isBot}
		<p class="text-muted-foreground">Passive income is available to player accounts.</p>
	{:else if loadError}
		<Button variant="outline" onclick={load}>Retry loading income</Button>
	{:else if income}
		<div class="grid gap-4 md:grid-cols-2">
			<Card.Root>
				<Card.Header><Card.Title>Allowance</Card.Title><Card.Description>Earn $25 for each full hour, up to 24 hours between collections.</Card.Description></Card.Header>
				<Card.Content><p class="font-mono text-2xl font-semibold">{formatValue(income.allowance)}</p><p class="text-muted-foreground text-sm">Ready to collect</p></Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header><Card.Title>Savings</Card.Title><Card.Description>Earn 0.1% per day on up to $100,000. Interest accrues for up to seven days between savings actions.</Card.Description></Card.Header>
				<Card.Content class="space-y-3">
					<div><p class="font-mono text-2xl font-semibold">{formatValue(income.savings)}</p><p class="text-muted-foreground text-sm">{formatValue(income.interest)} interest ready to collect</p></div>
					<label class="block text-sm" for="savings-amount">Amount</label>
					<Input id="savings-amount" inputmode="decimal" placeholder="0.00" bind:value={amount} disabled={busy} />
					<div class="flex gap-2"><Button onclick={() => submit('deposit')} disabled={busy || !amount}>Deposit</Button><Button variant="outline" onclick={() => submit('withdraw')} disabled={busy || !amount}>Withdraw</Button></div>
				</Card.Content>
			</Card.Root>
		</div>
		<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
			<p class="text-sm">Wallet: <span class="font-mono font-semibold">{formatValue(income.balance)}</span></p>
			<Button onclick={() => submit('collect')} disabled={busy || (Number(income.allowance) === 0 && Number(income.interest) === 0)}>Collect earnings</Button>
		</div>
	{:else}
		<p class="text-muted-foreground">Loading earnings…</p>
	{/if}
</div>
