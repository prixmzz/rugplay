import { get, writable } from 'svelte/store';
import { USER_DATA } from './user-data';

export const GEMS_BALANCE = writable<number | null>(null);

export async function fetchGemsBalance() {
	const userId = get(USER_DATA)?.id;
	if (!userId) return;
	try {
		const response = await fetch('/api/shop/inventory', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
		if (!response.ok) return;
		const data = await response.json();
		if (get(USER_DATA)?.id === userId) GEMS_BALANCE.set(data.gems ?? 0);
	} catch (e) {
		console.error('Error fetching gems balance:', e);
	}
}
