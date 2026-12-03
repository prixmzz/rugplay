import { desc, ilike, or } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { user } from '$lib/server/db/schema';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, url }) => {
	await parent();
	const search = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
	const matches = `%${search}%`;
	const users = await db.select({ id: user.id, name: user.name, username: user.username, isBot: user.isBot, isBanned: user.isBanned })
		.from(user).where(search ? or(ilike(user.name, matches), ilike(user.username, matches)) : undefined)
		.orderBy(desc(user.id)).limit(40);
	return { users, search };
};
