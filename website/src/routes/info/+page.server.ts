import { db } from '$lib/server/db';
import { transaction } from '$lib/server/db/schema';
import { and, count, gte, inArray, sql } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
	const [stats] = await db.select({
		markets: sql<number>`(select count(*)::int from coin where is_listed)`,
		players: sql<number>`(select count(*)::int from "user" where not is_bot)`,
		bots: sql<number>`(select count(*)::int from bot_profile b join "user" u on u.id = b.user_id where u.is_bot and u.is_banned is not true)`,
		trades: count(),
		volume: sql<string>`coalesce(sum(${transaction.totalBaseCurrencyAmount}), 0)`
	}).from(transaction).where(and(inArray(transaction.type, ['BUY', 'SELL']), gte(transaction.timestamp, dayAgo)));
	return { stats: {
		markets: Number(stats.markets), players: Number(stats.players), bots: Number(stats.bots),
		trades: Number(stats.trades), volume: Number(stats.volume)
	} };
};
