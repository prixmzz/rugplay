<script lang="ts">
	import * as Sidebar from '$lib/components/ui/sidebar';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as Avatar from '$lib/components/ui/avatar';
	import { Badge } from '$lib/components/ui/badge';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Moon01Icon,
		Sun01Icon,
		Logout01Icon,
		Activity01Icon,
		TradeUpIcon,
		TradeDownIcon,
		UserIcon,
		Settings01Icon,
		GiftIcon,
		Shield01Icon,
		JusticeScale01Icon,
		ShieldUserIcon,
		BookOpen01Icon,
		CrownIcon,
		Key01Icon,
		ArrowDown01Icon
	} from '@hugeicons/core-free-icons';
	import { mode, setMode } from 'mode-watcher';
	import type { HTMLAttributes } from 'svelte/elements';
	import { USER_DATA } from '$lib/stores/user-data';
	import { PORTFOLIO_SUMMARY, fetchPortfolioSummary } from '$lib/stores/portfolio-data';
	import { useSidebar } from '$lib/components/ui/sidebar/index.js';
	import SignInConfirmDialog from './SignInConfirmDialog.svelte';
	import DailyRewards from './DailyRewards.svelte';
	import PromoCodeDialog from './PromoCodeDialog.svelte';
	import UserManualModal from './UserManualModal.svelte';
	import { signOut } from '$lib/auth-client';
	import { formatValue, getPublicUrl } from '$lib/utils';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { liveTradesStore, isLoadingTrades, observeRealtime } from '$lib/stores/websocket';
	import { Activity, ArrowDownLeft, ArrowUpRight, Bell, Bot, BriefcaseBusiness, Coins, Gamepad2, Gem, House, Info, Landmark, LayoutGrid, PackagePlus, PiggyBank, ShoppingBag, Store, Trophy, Wallet } from 'lucide-svelte';
	import { onMount } from 'svelte';
	import { UNREAD_COUNT, fetchNotifications } from '$lib/stores/notifications';
	import { NEW_ACHIEVEMENTS_COUNT } from '$lib/stores/achievements';
	import { ARCADE_STATS, fetchArcadeStats } from '$lib/stores/arcade-stats';
	import { GEMS_BALANCE, fetchGemsBalance } from '$lib/stores/gems';

	const data = {
		navMain: [
			{ title: 'Home', url: '/', Icon: House },
			{ title: 'Market', url: '/market', Icon: Store },
			{ title: 'Arcade', url: '/arcade', Icon: Gamepad2 },
			{ title: 'Leaderboard', url: '/leaderboard', Icon: Trophy },
			{ title: 'Shop', url: '/shop', Icon: ShoppingBag },
			{ title: 'Achievements', url: '/achievements', Icon: Trophy },
			{ title: 'Portfolio', url: '/portfolio', Icon: BriefcaseBusiness },
			{ title: 'Earn', url: '/earn', Icon: PiggyBank },
			{ title: 'Treemap', url: '/treemap', Icon: LayoutGrid },
			{ title: 'Create coin', url: '/coin/create', Icon: PackagePlus },
			{ title: 'Notifications', url: '/notifications', Icon: Bell },
			{ title: 'Info', url: '/info', Icon: Info }
		]
	};
	type MenuButtonProps = HTMLAttributes<HTMLAnchorElement | HTMLButtonElement>;

	const sidebar = useSidebar();
	const { setOpenMobile } = sidebar;
	let compact = $derived(sidebar.state === 'collapsed' && !sidebar.isMobile);
	let shouldSignIn = $state(false);
	let showPromoCode = $state(false);
	let showUserManual = $state(false);

	onMount(() => {
		if ($USER_DATA) {
			fetchPortfolioSummary();
			fetchNotifications();
			fetchArcadeStats();
			fetchGemsBalance();
			fetch('/api/achievements/unclaimed')
				.then((r) => r.json())
				.then((d) => NEW_ACHIEVEMENTS_COUNT.set(d.count))
				.catch(() => {});
		} else {
			PORTFOLIO_SUMMARY.set(null);
			ARCADE_STATS.set(null);
		}
		const stopPortfolio = observeRealtime(() => {
			if ($USER_DATA) return fetchPortfolioSummary();
		}, { account: true, market: true });
		const stopGems = observeRealtime(() => {
			if ($USER_DATA) return fetchGemsBalance();
		}, { account: true });
		return () => { stopPortfolio(); stopGems(); };
	});

	function isNavActive(url: string, pathname: string): boolean {
		if (url === '/') return pathname === '/';
		if (url === '/coin/create') return pathname === url;
		if (url === '/market') {
			return (
				pathname === url ||
				(pathname.startsWith('/coin/') && pathname !== '/coin/create')
			);
		}
		return pathname === url || pathname.startsWith(`${url}/`);
	}

	function handleNavClick() {
		setOpenMobile(false);
	}

	function handleModeToggle() {
		setMode(mode.current === 'light' ? 'dark' : 'light');
		// Remove setOpenMobile(false) to keep menu open
	}

	function formatCurrency(value: number): string {
		return value.toLocaleString('en-US', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		});
	}

	function handleLiveTradesClick() {
		goto('/live');
		setOpenMobile(false);
	}

	async function handleTradeClick(coinSymbol: string, trade: any) {
		if (trade.type === 'TRANSFER_IN' || trade.type === 'TRANSFER_OUT') {
			const targetPath = `/user/${trade.username}`;
			await goto(targetPath, { invalidateAll: true });
		} else {
			const targetPath = `/coin/${coinSymbol.toLowerCase()}`;
			await goto(targetPath, { invalidateAll: true });
		}
		setOpenMobile(false);
	}

	function handleAccountClick() {
		if ($USER_DATA) {
			goto(`/user/${$USER_DATA.id}`);
			setOpenMobile(false);
		}
	}

	function handleSettingsClick() {
		goto('/settings');
		setOpenMobile(false);
	}

	function handleAdminClick() {
		goto('/admin');
		setOpenMobile(false);
	}

	function handleTermsClick() {
		goto('/legal/terms');
		setOpenMobile(false);
	}

	function handlePrivacyClick() {
		goto('/legal/privacy');
		setOpenMobile(false);
	}

	function handleUserManualClick() {
		showUserManual = true;
		setOpenMobile(false);
	}

	function handlePrestigeClick() {
		goto('/prestige');
		setOpenMobile(false);
	}

	function handleAPIClick() {
		goto('/api');
		setOpenMobile(false);
	}
</script>

<SignInConfirmDialog bind:open={shouldSignIn} />
<PromoCodeDialog bind:open={showPromoCode} />
<UserManualModal bind:open={showUserManual} />
<Sidebar.Root collapsible="icon">
	<Sidebar.Header>
		<div class="flex items-center gap-2 px-2 py-2">
			<img src="/rugplay.svg" class="h-5 w-5" alt="twoblade" />
			<div class="flex items-center gap-2">
				<span class="text-base font-semibold">Rugplay</span>
				{#if $USER_DATA?.isAdmin}
					<span class="text-muted-foreground text-xs">| Admin</span>
				{/if}
			</div>
		</div>
	</Sidebar.Header>

	<Sidebar.Content class="group-data-[collapsible=icon]:overflow-y-auto group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:[scrollbar-width:none]">
		<Sidebar.Group>
			<Sidebar.GroupContent>
				<Sidebar.Menu>
					{#each data.navMain as item}
						{@const active = isNavActive(item.url, page.url.pathname)}
						<Sidebar.MenuItem>
							<Sidebar.MenuButton isActive={active} tooltipContent={item.title}>
								{#snippet child({ props }: { props: MenuButtonProps })}
									<a
										{...props}
										href={item.url || '/'}
										aria-label={item.title}
										aria-current={active ? 'page' : undefined}
										data-active={active}
										onclick={handleNavClick}
										class={`${props.class} h-7! ${item.title === 'Notifications' && !$USER_DATA ? 'pointer-events-none opacity-50' : ''}`}
									>
										<item.Icon />
										{#if !compact}<span>{item.title}</span>{/if}
										{#if item.title === 'Notifications' && $UNREAD_COUNT > 0 && $USER_DATA}
											<Sidebar.MenuBadge class="bg-primary text-primary-foreground">
												{$UNREAD_COUNT > 99 ? '99+' : $UNREAD_COUNT}
											</Sidebar.MenuBadge>
										{/if}
										{#if item.title === 'Achievements' && $NEW_ACHIEVEMENTS_COUNT > 0 && $USER_DATA}
											<Sidebar.MenuBadge class="bg-yellow-500 text-black">
												{$NEW_ACHIEVEMENTS_COUNT > 99 ? '99+' : $NEW_ACHIEVEMENTS_COUNT}
											</Sidebar.MenuBadge>
										{/if}
									</a>
								{/snippet}
							</Sidebar.MenuButton>
						</Sidebar.MenuItem>
					{/each}
				</Sidebar.Menu>
			</Sidebar.GroupContent>
		</Sidebar.Group>

		<!-- Daily Rewards -->
		{#if $USER_DATA}
			<Sidebar.Group>
				<Sidebar.GroupContent>
					<div class={compact ? '' : 'px-2 py-1'}>
						<DailyRewards {compact} />
					</div>
				</Sidebar.GroupContent>
			</Sidebar.Group>
		{/if}

		<!-- Live Trades -->
		<Sidebar.Group>
			{#if compact}
				<Sidebar.Menu>
					<Sidebar.MenuItem><Sidebar.MenuButton tooltipContent="Live trades" aria-label="Live trades" onclick={handleLiveTradesClick}><Activity /></Sidebar.MenuButton></Sidebar.MenuItem>
					{#each $liveTradesStore as trade, index (trade.id ?? `${trade.timestamp}-${index}`)}
						<Sidebar.MenuItem>
							<Sidebar.MenuButton tooltipContent={`${trade.type} *${trade.coinSymbol} · ${formatValue(trade.totalValue, true)} · @${trade.username}`} aria-label={`${trade.type} ${trade.coinSymbol} from ${trade.username}`} data-user-preview={trade.userId || trade.username} onclick={() => handleTradeClick(trade.coinSymbol, trade)}>
								{#if trade.isBot}<Bot class="text-violet-500" />{:else if trade.type === 'BUY'}<ArrowUpRight class="text-green-500" />{:else}<ArrowDownLeft class="text-red-500" />{/if}
							</Sidebar.MenuButton>
						</Sidebar.MenuItem>
					{/each}
				</Sidebar.Menu>
			{:else}
			<Sidebar.GroupLabel class="flex items-center justify-between">
				<div class="flex items-center gap-2">
					<HugeiconsIcon icon={Activity01Icon} class="h-4 w-4" />
					<span>Live Trades</span>
				</div>
				<button
					onclick={handleLiveTradesClick}
					class="text-muted-foreground hover:text-foreground cursor-pointer text-xs transition-colors"
				>
					View All
				</button>
			</Sidebar.GroupLabel>
			<Sidebar.GroupContent>
				<div class="space-y-1 px-2 py-1">
					{#if $isLoadingTrades && !$liveTradesStore.length}
						{#each Array(5) as _, i}
							<div class="flex items-center gap-2 py-1 text-xs">
								<div class="flex items-center gap-1">
									<Skeleton class="h-3 w-3 rounded-full" />
									<Skeleton class="h-4 w-8" />
								</div>
								<div class="flex-1">
									<div class="flex items-center gap-1">
										<Skeleton class="h-3 w-12" />
										<Skeleton class="h-3 w-28" />
									</div>
								</div>
							</div>
						{/each}
					{:else if $liveTradesStore.length === 0}
						<div class="text-muted-foreground py-2 text-center text-xs">No live trades yet...</div>
					{:else}
						{#each $liveTradesStore as trade, index (trade.id ?? `${trade.timestamp}-${index}`)}
							<button
								onclick={() => handleTradeClick(trade.coinSymbol, trade)}
								data-user-preview={trade.userId || trade.username}
								class="hover:bg-muted/50 flex w-full cursor-pointer items-center gap-2 rounded px-1 py-1 text-left text-xs transition-colors"
							>
								<div class="flex items-center gap-1">
									{#if trade.type === 'TRANSFER_IN' || trade.type === 'TRANSFER_OUT'}
										<HugeiconsIcon icon={Activity01Icon} class="h-3 w-3 text-blue-500" />
										<Badge
											variant="outline"
											class="h-4 border-blue-500 px-1 py-0 text-[10px] text-blue-500"
										>
											{trade.type === 'TRANSFER_IN' ? 'REC' : 'SENT'}
										</Badge>
									{:else if trade.type === 'BUY'}
										<HugeiconsIcon icon={TradeUpIcon} class="h-3 w-3 text-green-500" />
										<Badge
											variant="outline"
											class="h-4 border-green-500 px-1 py-0 text-[10px] text-green-500"
										>
											BUY
										</Badge>
									{:else}
										<HugeiconsIcon icon={TradeDownIcon} class="h-3 w-3 text-red-500" />
										<Badge
											variant="outline"
											class="h-4 border-red-500 px-1 py-0 text-[10px] text-red-500"
										>
											SELL
										</Badge>
									{/if}
								</div>
								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-1">
										<span class="text-foreground shrink-0 font-medium">
											{formatValue(trade.totalValue)}
										</span>
										{#if trade.type === 'TRANSFER_IN' || trade.type === 'TRANSFER_OUT'}
											{#if trade.amount > 0}
												<span class="text-muted-foreground">*{trade.coinSymbol}</span>
											{/if}
											<span class="text-muted-foreground">
												{trade.type === 'TRANSFER_IN' ? 'to' : 'from'}
											</span>
										{:else}
											<span class="text-muted-foreground">*{trade.coinSymbol}</span>
											<span class="text-muted-foreground">by</span>
										{/if}
										{#if trade.isBot}
											<Badge variant="outline" class="h-4 shrink-0 px-1 text-[9px]">BOT</Badge>
										{/if}
										<span class="text-muted-foreground truncate" title={`@${trade.username}`}>@{trade.username}</span>
									</div>
								</div>
							</button>
						{/each}
					{/if}
				</div>
			</Sidebar.GroupContent>
			{/if}
		</Sidebar.Group>

		<!-- Portfolio Summary -->
		{#if $USER_DATA}
			<Sidebar.Group>
				<Sidebar.GroupLabel>Portfolio</Sidebar.GroupLabel>
				<Sidebar.GroupContent>
					<Sidebar.Menu class={compact ? '' : 'rounded-lg border bg-background/45 p-1.5'}>
						{#each [
							{ label: 'Total value', href: '/portfolio', amount: $PORTFOLIO_SUMMARY?.totalValue, Icon: Landmark, money: true },
							{ label: 'Spendable cash', href: '/portfolio', amount: $PORTFOLIO_SUMMARY?.baseCurrencyBalance, Icon: Wallet, money: true },
							{ label: 'Coin holdings', href: '/portfolio', amount: $PORTFOLIO_SUMMARY?.totalCoinValue, Icon: Coins, money: true },
							{ label: 'Gems', href: '/shop', amount: $GEMS_BALANCE ?? undefined, Icon: Gem, money: false }
						] as stat (stat.label)}
							{@const exact = stat.amount === undefined ? 'Loading' : stat.money ? `$${formatCurrency(stat.amount)}` : stat.amount.toLocaleString()}
							<Sidebar.MenuItem>
								<Sidebar.MenuButton size="sm" tooltipContent={`${stat.label}: ${exact}`}>
									{#snippet child({ props })}
										<a {...props} href={stat.href} title={`${stat.label}: ${exact}`} aria-label={`${stat.label}: ${exact}`} onclick={() => setOpenMobile(false)}>
											<stat.Icon class="size-4 shrink-0" />
											{#if !compact}<span class="min-w-0 flex-1 truncate">{stat.label}</span><span class="max-w-[44%] truncate font-mono text-xs font-medium">{stat.amount === undefined ? '—' : stat.money ? formatValue(stat.amount, true) : Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(stat.amount)}</span>{/if}
										</a>
									{/snippet}
								</Sidebar.MenuButton>
							</Sidebar.MenuItem>
						{/each}
					</Sidebar.Menu>
				</Sidebar.GroupContent>
			</Sidebar.Group>
		{/if}
	</Sidebar.Content>

	{#if $USER_DATA}
		<Sidebar.Footer>
			<Sidebar.Menu>
				<Sidebar.MenuItem>
					<DropdownMenu.Root>
						<DropdownMenu.Trigger>
							{#snippet child({ props })}
								<Sidebar.MenuButton
									size="lg"
									class="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
									{...props}
								>
									<Avatar.Root class="size-8 rounded-lg">
										<Avatar.Image src={getPublicUrl($USER_DATA.image)} alt={$USER_DATA.name} />
										<Avatar.Fallback class="rounded-lg">?</Avatar.Fallback>
									</Avatar.Root>
									<div class="grid flex-1 text-left text-sm leading-tight">
										<span class="truncate font-medium">{$USER_DATA.name}</span>
										<span class="truncate text-xs">@{$USER_DATA.username}</span>
									</div>
									<HugeiconsIcon icon={ArrowDown01Icon} class="ml-auto size-4" />
								</Sidebar.MenuButton>
							{/snippet}
						</DropdownMenu.Trigger>
						<DropdownMenu.Content
							class="w-(--bits-dropdown-menu-anchor-width) min-w-56 rounded-lg p-2"
							side={sidebar.isMobile ? 'bottom' : 'right'}
							align="end"
							sideOffset={4}
						>
							<DropdownMenu.Label class="p-0 font-normal">
								<div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
									<Avatar.Root class="size-8 rounded-lg">
										<Avatar.Image src={getPublicUrl($USER_DATA.image)} alt={$USER_DATA.name} />
										<Avatar.Fallback class="rounded-lg">?</Avatar.Fallback>
									</Avatar.Root>
									<div class="grid flex-1 text-left text-sm leading-tight">
										<span class="truncate font-medium">{$USER_DATA.name}</span>
										<span class="truncate text-xs">@{$USER_DATA.username}</span>
									</div>
								</div>
							</DropdownMenu.Label>
							<DropdownMenu.Separator />

							<!-- Profile & Settings Group -->
							<DropdownMenu.Group>
								<DropdownMenu.Item onclick={handleAccountClick}>
									<HugeiconsIcon icon={UserIcon} />
									Account
								</DropdownMenu.Item>
								<DropdownMenu.Item onclick={handleSettingsClick}>
									<HugeiconsIcon icon={Settings01Icon} />
									Settings
								</DropdownMenu.Item>
								<DropdownMenu.Item onclick={handlePrestigeClick}>
									<HugeiconsIcon icon={CrownIcon} />
									Prestige
								</DropdownMenu.Item>
							</DropdownMenu.Group>

							<DropdownMenu.Separator />

							<!-- Features Group -->
							<DropdownMenu.Group>
								<DropdownMenu.Item onclick={handleAPIClick}>
									<HugeiconsIcon icon={Key01Icon} />
									API
								</DropdownMenu.Item>
								<DropdownMenu.Item
									onclick={() => {
										showPromoCode = true;
										setOpenMobile(false);
									}}
								>
									<HugeiconsIcon icon={GiftIcon} />
									Promo code
								</DropdownMenu.Item>
								<DropdownMenu.Item onclick={handleUserManualClick}>
									<HugeiconsIcon icon={BookOpen01Icon} />
									User Manual
								</DropdownMenu.Item>
								<DropdownMenu.Item onclick={handleModeToggle}>
									{#if mode.current === 'light'}
										<HugeiconsIcon icon={Moon01Icon} />
										Dark Mode
									{:else}
										<HugeiconsIcon icon={Sun01Icon} />
										Light Mode
									{/if}
								</DropdownMenu.Item>
							</DropdownMenu.Group>

							{#if $USER_DATA?.isAdmin}
								<DropdownMenu.Separator />
								<!-- Admin Group -->
								<DropdownMenu.Group>
									<DropdownMenu.Item
										onclick={handleAdminClick}
										class="text-primary hover:text-primary!"
									>
										<HugeiconsIcon icon={Shield01Icon} class="text-primary" />
										Admin Panel
									</DropdownMenu.Item>
								</DropdownMenu.Group>
							{/if}

							<DropdownMenu.Separator />

							<!-- Legal Group -->
							<DropdownMenu.Group>
								<DropdownMenu.Item onclick={handleTermsClick}>
									<HugeiconsIcon icon={JusticeScale01Icon} />
									Terms of Service
								</DropdownMenu.Item>
								<DropdownMenu.Item onclick={handlePrivacyClick}>
									<HugeiconsIcon icon={ShieldUserIcon} />
									Privacy Policy
								</DropdownMenu.Item>
							</DropdownMenu.Group>

							<DropdownMenu.Separator />

							<!-- Sign Out -->
							<DropdownMenu.Item
								onclick={() => {
									signOut().then(() => {
										USER_DATA.set(null);
										window.location.reload();
									});
								}}
							>
								<HugeiconsIcon icon={Logout01Icon} />
								Log out
							</DropdownMenu.Item>
						</DropdownMenu.Content>
					</DropdownMenu.Root>
				</Sidebar.MenuItem>
			</Sidebar.Menu>
		</Sidebar.Footer>
	{:else}
		<Sidebar.Footer>
			<Sidebar.Menu>
				<Sidebar.MenuItem>
					<Sidebar.MenuButton>
						{#snippet child({ props }: { props: MenuButtonProps })}
							<a href="/legal/terms" onclick={handleTermsClick} class={`${props.class}`}>
								<HugeiconsIcon icon={JusticeScale01Icon} />
								<span>Terms of Service</span>
							</a>
						{/snippet}
					</Sidebar.MenuButton>
				</Sidebar.MenuItem>
				<Sidebar.MenuItem>
					<Sidebar.MenuButton>
						{#snippet child({ props }: { props: MenuButtonProps })}
							<a href="/legal/privacy" onclick={handlePrivacyClick} class={`${props.class}`}>
								<HugeiconsIcon icon={ShieldUserIcon} />
								<span>Privacy Policy</span>
							</a>
						{/snippet}
					</Sidebar.MenuButton>
				</Sidebar.MenuItem>
			</Sidebar.Menu>
		</Sidebar.Footer>
	{/if}
</Sidebar.Root>
