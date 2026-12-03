import { desc, ilike, or, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { coin } from '$lib/server/db/schema';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, url }) => {
	await parent();
	const search = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
	const matches = `%${search}%`;
	const coins = await db.select().from(coin)
		.where(search ? or(ilike(coin.symbol, matches), ilike(coin.name, matches)) : undefined)
		.orderBy(sql`${coin.deletedAt} is not null`, desc(coin.updatedAt)).limit(40);
	return { coins: coins.map((record) => ({ ...record, currentPrice: Number(record.currentPrice) })), search };
};
