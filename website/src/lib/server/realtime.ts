import { redis } from '$lib/server/redis';

function publish(channel: string, payload: Record<string, unknown>) {
	void redis.publish(channel, JSON.stringify(payload)).catch((error) => console.error(`Could not publish ${channel}:`, error));
}

export function publishAccountUpdate(userId: string | number) {
	publish(`notifications:${userId}`, { type: 'account_update', userId: String(userId) });
}

export function publishMarketUpdate(coinSymbol?: string) {
	publish('markets:change', { type: 'market_update', coinSymbol });
}

export function publishHoldersUpdate(coinSymbol: string) {
	publish(`holders:${coinSymbol}`, { type: 'holders_update', coinSymbol });
	publishMarketUpdate(coinSymbol);
}
