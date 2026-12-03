import { auth } from '$lib/auth';
import { db } from '$lib/server/db';
import { user } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { json, error } from '@sveltejs/kit';
import { CRATE_TIERS, MAX_CRATE_BATCH, type CrateTierId } from '$lib/data/shop-catalog';
import { checkAndAwardAchievements } from '$lib/server/achievements';
import { crateWallet, settleCrates } from '$lib/server/shop-crates';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) throw error(401, 'Unauthorized');
	const userId = Number(session.user.id);
	const body = await request.json().catch(() => null);
	const tierId = body?.tier ?? 'standard';
	const count = body?.count ?? 1;
	if (typeof tierId !== 'string' || !Object.hasOwn(CRATE_TIERS, tierId)) return json({ error: 'Invalid crate tier' }, { status: 400 });
	if (!Number.isInteger(count) || count < 1 || count > MAX_CRATE_BATCH) {
		throw error(400, `Choose between 1 and ${MAX_CRATE_BATCH} crates`);
	}

	const tier = CRATE_TIERS[tierId as CrateTierId];
	const cost = tier.cost * count;
	const result = await db.transaction(async tx => {
		const [wallet] = await tx.select(crateWallet).from(user).where(eq(user.id, userId)).for('update');
		if (!wallet) throw error(404, 'User not found');
		if (wallet.gems < cost) return { error: `Not enough gems. You need ${cost} to open ${count} ${count === 1 ? 'crate' : 'crates'}.` };
		return settleCrates(tx, wallet, tier, count, cost);
	});

	if ('error' in result) return json({ error: result.error }, { status: 400 });
	void checkAndAwardAchievements(userId, ['shop'], { cratesOpened: result.cratesOpened });
	return json(result);
};
