<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Check, Clock3, Gift, LoaderCircle } from 'lucide-svelte';
	import { USER_DATA } from '$lib/stores/user-data';
	import { fetchPortfolioSummary } from '$lib/stores/portfolio-data';
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { formatTimeRemaining } from '$lib/utils';
	import { haptic } from '$lib/stores/haptics';

	let { compact = false }: { compact?: boolean } = $props();

	interface RewardStatus {
		canClaim: boolean;
		rewardAmount: number;
		baseReward: number;
		prestigeBonus?: number;
		prestigeLevel?: number;
		timeRemaining: number;
		nextClaimTime: string | null;
		totalRewardsClaimed: number;
		lastRewardClaim: string | null;
		loginStreak: number;
	}

	type ClaimState = 'idle' | 'loading' | 'success';

	let rewardStatus = $state<RewardStatus | null>(null);
	let claimState = $state<ClaimState>('idle');
	let error = $state<string | null>(null);

	let claimableAt = $state<number | null>(null);
	let now = $state(Date.now());
	let timeRemaining = $derived(claimableAt === null ? 0 : Math.max(0, claimableAt - now));
	let label = $derived.by(() => {
		if (claimState === 'loading') return 'Claiming daily reward…';
		if (claimState === 'success') return 'Daily reward claimed';
		if (error) return 'Retry loading daily reward';
		if (!rewardStatus) return 'Loading daily reward…';
		return rewardStatus.canClaim ? `Claim $${formatCurrency(rewardStatus.rewardAmount)} daily reward` : `Next reward in ${formatTimeRemaining(timeRemaining)}`;
	});

	$effect(() => {
		if ($USER_DATA) {
			fetchRewardStatus();
			const interval = setInterval(() => {
				now = Date.now();
				if (rewardStatus && !rewardStatus.canClaim && claimableAt !== null && now >= claimableAt) {
					claimableAt = null;
					fetchRewardStatus();
				}
			}, 15000);

			return () => clearInterval(interval);
		}
	});

	async function fetchRewardStatus() {
		const id = $USER_DATA?.id;
		try {
			const response = await fetch('/api/rewards/claim', { signal: AbortSignal.timeout(8000) });
			if (id !== $USER_DATA?.id) return;
			if (response.ok) {
				const status: RewardStatus = await response.json();
				rewardStatus = status;
				now = Date.now();
				claimableAt = status.canClaim ? null : now + status.timeRemaining;
				error = null;
			} else {
				error = 'Failed to fetch reward status';
			}
		} catch (err) {
			if (id !== $USER_DATA?.id) return;
			error = 'Network error';
			console.error('Error fetching reward status:', err);
		}
	}

	async function claimReward() {
		if (!rewardStatus?.canClaim || claimState === 'loading') return;

		claimState = 'loading';
		error = null;

		try {
			const response = await fetch('/api/rewards/claim', {
				method: 'POST'
			});

			if (response.ok) {
				const result = await response.json();
				claimState = 'success';

				haptic.trigger('success');

				const prestigeBonus = result.prestigeBonus || 0;
				const hasPrestigeBonus = prestigeBonus > 0;

				toast.success(`Daily reward claimed! +$${formatCurrency(result.rewardAmount)}`, {
					description: hasPrestigeBonus 
						? `Base: $${formatCurrency(result.baseReward)} + Prestige bonus: $${formatCurrency(prestigeBonus)} | Streak: ${rewardStatus.loginStreak} days 🔥`
						: rewardStatus.loginStreak > 0
							? `Login streak: ${rewardStatus.loginStreak} days 🔥`
							: undefined,
					action: {
						label: 'View Portfolio',
						onClick: () => {
							goto('/portfolio');
						}
					}
				});

				if ($USER_DATA) {
					await fetchPortfolioSummary();
				}

				await fetchRewardStatus();

				setTimeout(() => {
					claimState = 'idle';
				}, 1000);
			} else {
				const errorData = await response.json();
				if (response.status === 429 && errorData.timeRemaining) {
					await fetchRewardStatus();

					const hours = Math.floor(errorData.timeRemaining / (60 * 60 * 1000));
					const minutes = Math.floor((errorData.timeRemaining % (60 * 60 * 1000)) / (60 * 1000));
					const timeText = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;

					const streakDescription =
						rewardStatus?.loginStreak > 0
							? `Login streak: ${rewardStatus.loginStreak} days 🔥. Next reward available in ${timeText}. Come back later!`
							: `Next reward available in ${timeText}. Come back later!`;

					toast.info('Daily reward on cooldown', {
						description: streakDescription
					});
				} else {
					error = errorData.error || errorData.message || 'Failed to claim reward';
					toast.error('Failed to claim reward');
				}
			}
		} catch (err) {
			error = 'Network error';
			haptic.trigger('error');
			toast.error('Network error', {
				description: 'Please check your connection and try again.'
			});
			console.error('Error claiming reward:', err);
		} finally {
			if (claimState !== 'success') {
				claimState = 'idle';
			}
		}
	}

	function formatCurrency(value: number): string {
		return value.toLocaleString('en-US', {
			minimumFractionDigits: 0,
			maximumFractionDigits: 0
		});
	}
</script>

<Button
	onclick={() => error ? fetchRewardStatus() : claimReward()}
	disabled={claimState === 'loading' || (!error && !rewardStatus?.canClaim)}
	class="w-full transition-colors {compact ? 'size-8 p-0' : ''}"
	aria-label={label}
	title={compact ? label : undefined}
	size="sm"
	variant={claimState === 'success' ? 'secondary' : rewardStatus?.canClaim ? 'default' : 'outline'}
>
	{#if claimState === 'loading' || (!rewardStatus && !error)}
		<LoaderCircle class="size-4 animate-spin" />
	{:else if claimState === 'success'}
		<Check class="size-4" />
	{:else if rewardStatus?.canClaim || error}
		<Gift class="size-4" />
	{:else}
		<Clock3 class="size-4" />
	{/if}
	{#if !compact}<span class="truncate">{label}</span>{/if}
</Button>
