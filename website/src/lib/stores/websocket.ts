import { get, writable } from 'svelte/store';
import { browser } from '$app/environment';
import { env } from '$env/dynamic/public';
import { NOTIFICATIONS, UNREAD_COUNT } from './notifications';
import { NEW_ACHIEVEMENTS_COUNT } from './achievements';
import { USER_DATA } from './user-data';
import { toast } from 'svelte-sonner';
import { goto } from '$app/navigation';
import { SIDEBAR_TRADE_MIN_VALUE } from '$lib/data/constants';
import { coalescedRefresh } from '$lib/utils/coalesced-refresh';

export interface LiveTrade {
    id?: number;
    type: 'BUY' | 'SELL' | 'TRANSFER_IN' | 'TRANSFER_OUT';
    username: string;
    amount: number;
    coinSymbol: string;
    coinName?: string;
    coinIcon?: string;
    totalValue: number;
    price: number;
    timestamp: number;
    userId: string;
    userImage?: string;
    isBot?: boolean;
}

export interface PriceUpdate {
    coinSymbol: string;
    currentPrice: number;
    marketCap: number;
    change24h: number;
    volume24h: number;
    poolCoinAmount?: number;
    poolBaseCurrencyAmount?: number;
    poolCoinAmountExact?: string;
    poolBaseCurrencyAmountExact?: string;
    heldSupply?: number;
    poolQuoteOnly?: boolean;
    deletedAt?: string;
    updatedAt?: string;
}

export interface ArcadeActivity {
    username: string;
    userImage?: string;
    userId: string;
    game: string;
    amount: number;
    won: boolean;
    timestamp: number;
}

// Constants
const RECONNECT_DELAY = 5000;
const HEARTBEAT_TIMEOUT = 75_000;
const MAX_LIVE_TRADES = 5;
const MAX_ALL_TRADES = 100;

// WebSocket state
let socket: WebSocket | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let activeCoin: string = '@global';
let shouldReconnect = false;
let authVersion = 0;
let supervisor: ReturnType<typeof setInterval> | undefined;
let lastMessageAt = 0;
let lastSnapshotAt = 0;

// Stores
export const liveTradesStore = writable<LiveTrade[]>([]);
export const allTradesStore = writable<LiveTrade[]>([]);
export const botTradesStore = writable<LiveTrade[]>([]);
export const playerTradesStore = writable<LiveTrade[]>([]);
export const marketRevision = writable(0);
export const accountRevision = writable(0);
export const snapshotRevision = writable(0);
export const holdersUpdateStore = writable<{ coinSymbol: string } | null>(null);
export const isConnectedStore = writable<boolean>(false);
export const isLoadingTrades = writable<boolean>(false);
export const priceUpdatesStore = writable<Record<string, PriceUpdate>>({});

function createArcadeActivityStore() {
    const STORAGE_KEY = 'arcade_activities';
    const MAX_ACTIVITIES = 50;

    // Load from localStorage on init
    let initialActivities: ArcadeActivity[] = [];
    if (typeof window !== 'undefined') {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
                initialActivities = JSON.parse(stored);
            }
        } catch (e) {
            console.error('Failed to load arcade activities from storage:', e);
        }
    }

    const { subscribe, update, set } = writable<ArcadeActivity[]>(initialActivities);

    return {
        subscribe,
        set,
        addActivity: (activity: ArcadeActivity) => {
            update(activities => {
                // Check for duplicates
                const isDuplicate = activities.some(a =>
                    a.userId === activity.userId &&
                    a.game === activity.game &&
                    a.amount === activity.amount &&
                    Math.abs(a.timestamp - activity.timestamp) < 1000 // Within 1 second
                );

                if (isDuplicate) {
                    return activities;
                }

                const newActivities = [activity, ...activities].slice(0, MAX_ACTIVITIES);

                if (typeof window !== 'undefined') {
                    try {
                        localStorage.setItem(STORAGE_KEY, JSON.stringify(newActivities));
                    } catch (e) {
                        console.error('Failed to save arcade activities to storage:', e);
                    }
                }

                return newActivities;
            });
        }
    };
}

export const arcadeActivityStore = createArcadeActivityStore();

type TradeMode = 'preview' | 'expanded';
let expandedViews = 0;
const tradeRequests = new Map<TradeMode, Promise<void>>();

// Comment callbacks
const commentSubscriptions = new Map<string, (message: any) => void>();

// Price update callbacks
const priceUpdateSubscriptions = new Map<string, (priceUpdate: PriceUpdate) => void>();

async function recentTrades(params: Record<string, string>): Promise<LiveTrade[]> {
    const response = await fetch(`/api/trades/recent?${new URLSearchParams(params)}`, {
        cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error('Could not load recent trades');
    return (await response.json()).trades;
}

function mergeSidebarTrades(incoming: LiveTrade[]) {
    liveTradesStore.update(current => {
        const trades = mergeTrades(current, incoming, MAX_ALL_TRADES);
        const visible = trades.slice(0, MAX_LIVE_TRADES);
        const latestBot = trades.find(trade => trade.isBot && Date.now() - trade.timestamp < 60 * 60 * 1000);
        return latestBot && !visible.some(trade => trade.isBot)
            ? [...visible.slice(0, MAX_LIVE_TRADES - 1), latestBot]
            : visible;
    });
}

export async function loadInitialTrades(mode: TradeMode = 'preview'): Promise<void> {
    if (!browser) return;
    const existing = tradeRequests.get(mode);
    if (existing) return existing;
    if (!get(mode === 'preview' ? liveTradesStore : allTradesStore).length) isLoadingTrades.set(true);

    const tasks = mode === 'preview' ? [
        recentTrades({ limit: String(MAX_LIVE_TRADES), minValue: String(SIDEBAR_TRADE_MIN_VALUE), includeBotSwaps: 'true' }).then(mergeSidebarTrades)
    ] : [
        recentTrades({ limit: String(MAX_ALL_TRADES) }).then(trades => allTradesStore.update(current => mergeTrades(current, trades, MAX_ALL_TRADES))),
        recentTrades({ limit: String(MAX_ALL_TRADES), actor: 'player' }).then(trades => playerTradesStore.update(current => mergeTrades(current, trades, MAX_ALL_TRADES))),
        recentTrades({ limit: String(MAX_ALL_TRADES), actor: 'bot' }).then(trades => botTradesStore.update(current => mergeTrades(current, trades, MAX_ALL_TRADES)))
    ];
    const request = Promise.allSettled(tasks).then(() => {
        tradeRequests.delete(mode);
        if (!tradeRequests.size) isLoadingTrades.set(false);
    });
    tradeRequests.set(mode, request);
    await request;
}

export function observeTradeFeed() {
    expandedViews++;
    void loadInitialTrades('expanded');
    return () => { expandedViews--; };
}

function refreshSnapshots() {
    lastSnapshotAt = Date.now();
    snapshotRevision.update(value => value + 1);
    void loadInitialTrades('preview');
    if (expandedViews) void loadInitialTrades('expanded');
}

/** Watch live changes and authoritative snapshots while a view is mounted. */
export function observeRealtime(refresh: () => Promise<unknown> | void, scope: { market?: boolean; account?: boolean } = {}) {
    const task = coalescedRefresh(refresh, scope.market ? 1800 : 650);
    const stores = [snapshotRevision, ...(scope.market ? [marketRevision] : []), ...(scope.account ? [accountRevision] : [])];
    let subscribed = false;
    const cleanup = stores.map(store => store.subscribe(() => {
        if (subscribed && document.visibilityState === 'visible') task.request();
    }));
    subscribed = true;
    return () => {
        task.stop();
        cleanup.forEach(unsubscribe => unsubscribe());
    };
}

function clearReconnectTimer(): void {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
}

function scheduleReconnect(): void {
    clearReconnectTimer();
    reconnectTimer = setTimeout(connect, RECONNECT_DELAY);
}

function isSocketConnected(): boolean {
    return socket?.readyState === WebSocket.OPEN;
}

function isSocketConnecting(): boolean {
    return socket?.readyState === WebSocket.CONNECTING;
}

function sendMessage(message: object): void {
    if (isSocketConnected()) {
        socket!.send(JSON.stringify(message));
    }
}

function mergeTrades(current: LiveTrade[], incoming: LiveTrade[], limit: number): LiveTrade[] {
    const byId = new Map<number | string, LiveTrade>();
    for (const trade of [...current, ...incoming]) {
        const key = trade.id ?? `${trade.timestamp}-${trade.userId}-${trade.coinSymbol}-${trade.type}`;
        byId.set(key, trade);
    }
    return [...byId.values()]
        .sort((a, b) => b.timestamp - a.timestamp || (b.id ?? 0) - (a.id ?? 0))
        .slice(0, limit);
}

function handleTradeMessage(message: any): void {
    const trade: LiveTrade = {
        ...message.data,
        timestamp: Number(message.data.timestamp)
    };

    if (message.type === 'live-trade') {
        mergeSidebarTrades([trade]);
    } else if (message.type === 'all-trades') {
        allTradesStore.update(trades => mergeTrades(trades, [trade], MAX_ALL_TRADES));
        const actorStore = trade.isBot ? botTradesStore : playerTradesStore;
        actorStore.update(trades => mergeTrades(trades, [trade], MAX_ALL_TRADES));
        if (trade.isBot || trade.totalValue >= SIDEBAR_TRADE_MIN_VALUE) mergeSidebarTrades([trade]);
        marketRevision.update(value => value + 1);
    }
}

function handleCommentMessage(message: any): void {
    const callback = commentSubscriptions.get(activeCoin);
    if (callback) {
        callback(message);
    }
}

function handlePriceUpdateMessage(message: any): void {
    const priceUpdate: PriceUpdate = {
        coinSymbol: message.coinSymbol,
        currentPrice: message.currentPrice,
        marketCap: message.marketCap,
        change24h: message.change24h,
        volume24h: message.volume24h,
        poolCoinAmount: message.poolCoinAmount,
        poolBaseCurrencyAmount: message.poolBaseCurrencyAmount,
        poolCoinAmountExact: message.poolCoinAmountExact,
        poolBaseCurrencyAmountExact: message.poolBaseCurrencyAmountExact,
        heldSupply: message.heldSupply,
        poolQuoteOnly: message.poolQuoteOnly,
        deletedAt: message.deletedAt,
        updatedAt: message.updatedAt
    };

    const previous = get(priceUpdatesStore)[priceUpdate.coinSymbol];
    if (previous?.updatedAt && priceUpdate.updatedAt && previous.updatedAt > priceUpdate.updatedAt) return;
    priceUpdatesStore.update(updates => ({
        ...updates,
        [message.coinSymbol]: priceUpdate
    }));

    // Call specific coin callback if subscribed
    const callback = priceUpdateSubscriptions.get(message.coinSymbol);
    if (callback) {
        callback(priceUpdate);
    }
    holdersUpdateStore.set({ coinSymbol: priceUpdate.coinSymbol });
}

function handleArcadeActivityMessage(message: any): void {
    if (message.arcadeActivity) {
        const arcadeActivity: ArcadeActivity = {
            username: message.arcadeActivity.username,
            userImage: message.arcadeActivity.userImage,
            userId: message.arcadeActivity.userId,
            game: message.arcadeActivity.game,
            amount: message.arcadeActivity.amount,
            won: message.arcadeActivity.won,
            timestamp: message.arcadeActivity.timestamp || Date.now()
        };

        arcadeActivityStore.addActivity(arcadeActivity);
    }
}

function handleWebSocketMessage(event: MessageEvent): void {
    try {
        const message = JSON.parse(event.data);

        switch (message.type) {
            case 'live-trade':
            case 'all-trades':
                handleTradeMessage(message);
                break;

            case 'price_update':
                handlePriceUpdateMessage(message);
                break;

            case 'market_update':
                marketRevision.update(value => value + 1);
                break;

            case 'holders_update':
                holdersUpdateStore.set({ coinSymbol: message.coinSymbol });
                break;

            case 'stream_status':
                if (get(isConnectedStore) !== (message.ready === true)) {
                    isConnectedStore.set(message.ready === true);
                    refreshSnapshots();
                    if (message.ready === true) void authenticateUser(get(USER_DATA)?.id);
                }
                break;

            case 'account_update':
                if (String(message.userId) === get(USER_DATA)?.id) accountRevision.update(value => value + 1);
                break;

            case 'arcade_activity':
                handleArcadeActivityMessage(message);
                break;

            case 'ping':
                sendMessage({ type: 'pong' });
                break;

            case 'new_comment':
            case 'comment_liked':
                handleCommentMessage(message);
                break;

            case 'notification':
                if (!get(USER_DATA) || (message.userId && String(message.userId) !== get(USER_DATA)?.id)) break;
                accountRevision.update(value => value + 1);
                const notification = {
                    id: Date.now(),
                    type: message.notificationType,
                    title: message.title,
                    message: message.message,
                    link: message.link,
                    isRead: false,
                    createdAt: message.timestamp,
                    data: message.amount ? { amount: message.amount } : null
                };

                NOTIFICATIONS.update(notifications => [notification, ...notifications]);
                UNREAD_COUNT.update(count => count + 1);

                if (message.achievementIcon) {
                    NEW_ACHIEVEMENTS_COUNT.increment();
                    toast.success(message.title, {
                        description: message.message,
                        action: {
                            label: 'View',
                            onClick: () => {
                                goto('/achievements');
                            }
                        },
                        duration: 6000
                    });
                } else {
                    toast.success(message.title, {
                        description: message.message,
                        action: {
                            label: 'View',
                            onClick: () => {
                                goto('/notifications');
                            }
                        },
                        duration: 5000
                    });
                }
                break;

            default:
                console.log('Unhandled message type:', message.type, message);
        }
    } catch (error) {
        console.error('Failed to process WebSocket message:', error);
    }
}

function resumeConnection() {
    if (document.visibilityState !== 'visible') return;
    if (socket && Date.now() - lastMessageAt > HEARTBEAT_TIMEOUT) socket.close();
    else if (!isSocketConnected()) connect();
    refreshSnapshots();
}

function connect(): void {
    if (!browser) return;
    if (!shouldReconnect) {
        shouldReconnect = true;
        document.addEventListener('visibilitychange', resumeConnection);
        window.addEventListener('online', resumeConnection);
        supervisor = setInterval(() => {
            if (socket && Date.now() - lastMessageAt > HEARTBEAT_TIMEOUT) socket.close();
            if (document.visibilityState === 'visible' && Date.now() - lastSnapshotAt >= (get(isConnectedStore) ? 45_000 : 12_000)) {
                refreshSnapshots();
            }
        }, 12_000);
        refreshSnapshots();
    }

    const websocketUrl = env.PUBLIC_WEBSOCKET_URL;
    if (!websocketUrl) return;

    // Don't connect if already connected or connecting
    if (isSocketConnected() || isSocketConnecting()) {
        return;
    }

    clearReconnectTimer();

    try {
        socket = new WebSocket(websocketUrl);
    } catch (error) {
        console.error('Invalid WebSocket URL:', error);
        return;
    }
    const currentSocket = socket;
    lastMessageAt = Date.now();

    socket.onopen = () => {
        if (socket !== currentSocket) return;
        lastMessageAt = Date.now();
        clearReconnectTimer();
        sendMessage({ type: 'set_coin', coinSymbol: activeCoin });
        refreshSnapshots();
    };

    socket.onmessage = event => {
        if (socket !== currentSocket) return;
        lastMessageAt = Date.now();
        handleWebSocketMessage(event);
    };

    socket.onclose = (event) => {
        if (socket !== currentSocket) return;
        console.log(`WebSocket disconnected. Code: ${event.code}`);
        isConnectedStore.set(false);
        socket = null;
        refreshSnapshots();
        if (shouldReconnect) scheduleReconnect();
    };

    socket.onerror = (error) => {
        if (socket !== currentSocket) return;
        console.error('WebSocket error:', error);
        isConnectedStore.set(false);
        currentSocket.close();
    };
}

function setCoin(coinSymbol: string): void {
    if (activeCoin !== coinSymbol && activeCoin !== '@global') {
        unsubscribeFromPriceUpdates(activeCoin);
    }

    activeCoin = coinSymbol;
    sendMessage({ type: 'set_coin', coinSymbol });
}

function disconnect(): void {
    shouldReconnect = false;
    authVersion++;
    clearReconnectTimer();
    clearInterval(supervisor);
    supervisor = undefined;
    if (browser) {
        document.removeEventListener('visibilitychange', resumeConnection);
        window.removeEventListener('online', resumeConnection);
    }

    if (socket) {
        socket.close();
        socket = null;
    }

    isConnectedStore.set(false);
}

function subscribeToComments(coinSymbol: string, callback: (message: any) => void): void {
    commentSubscriptions.set(coinSymbol, callback);
}

function unsubscribeFromComments(coinSymbol: string): void {
    commentSubscriptions.delete(coinSymbol);
}

function subscribeToPriceUpdates(coinSymbol: string, callback: (priceUpdate: PriceUpdate) => void): void {
    priceUpdateSubscriptions.set(coinSymbol, callback);
}

function unsubscribeFromPriceUpdates(coinSymbol: string): void {
    priceUpdateSubscriptions.delete(coinSymbol);
}

class WebSocketController {
    connect() {
        connect();
    }

    disconnect() {
        disconnect();
    }

    setCoin(coinSymbol: string) {
        setCoin(coinSymbol);
    }

    subscribeToComments(coinSymbol: string, callback: (message: any) => void) {
        subscribeToComments(coinSymbol, callback);
    }

    unsubscribeFromComments(coinSymbol: string) {
        unsubscribeFromComments(coinSymbol);
    }

    subscribeToPriceUpdates(coinSymbol: string, callback: (priceUpdate: PriceUpdate) => void) {
        subscribeToPriceUpdates(coinSymbol, callback);
    }

    unsubscribeFromPriceUpdates(coinSymbol: string) {
        unsubscribeFromPriceUpdates(coinSymbol);
    }

    loadInitialTrades(mode: 'preview' | 'expanded' = 'preview') {
        loadInitialTrades(mode);
    }

    setUser(userId?: string) {
        void authenticateUser(userId);
    }
}

async function authenticateUser(userId?: string): Promise<void> {
    const version = ++authVersion;
    const currentSocket = socket;
    if (!currentSocket || currentSocket.readyState !== WebSocket.OPEN) return;
    currentSocket.send(JSON.stringify({ type: 'set_user' }));
    if (!userId) return;
    try {
        const response = await fetch('/api/websocket/token', { method: 'POST', signal: AbortSignal.timeout(8000) });
        if (!response.ok) return;
        const { token } = await response.json();
        if (version === authVersion && socket === currentSocket && isSocketConnected()) {
            currentSocket.send(JSON.stringify({ type: 'set_user', token }));
        }
    } catch (error) {
        console.error('Failed to authenticate notifications:', error);
    }
}

export const websocketController = new WebSocketController();

// Auto-connect user when USER_DATA changes
if (typeof window !== 'undefined') {
    let subscribedUserId: string | undefined;
    USER_DATA.subscribe(user => {
        const userId = user?.id?.toString();
        if (userId === subscribedUserId) return;
        subscribedUserId = userId;
        websocketController.setUser(userId);
    });
}
