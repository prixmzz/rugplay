import { auth } from '$lib/auth';
import { CRATE_TIERS, type CrateTierId } from '$lib/data/shop-catalog';
import { checkAndAwardAchievements } from '$lib/server/achievements';
import { db } from '$lib/server/db';
import { shopCrateGift, user } from '$lib/server/db/schema';
import { crateWallet, isCrateGiftId, settleCrates } from '$lib/server/shop-crates';
import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, params }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) throw error(401, 'Sign in to open gifts');
	const userId = Number(session.user.id);
	if (!isCrateGiftId(params.giftId)) throw error(404, 'Gift not found');

	const result = await db.transaction(async tx => {
		const [wallet] = await tx.select(crateWallet).from(user).where(eq(user.id, userId)).for('update');
		if (!wallet) throw error(404, 'User not found');
		const [gift] = await tx.select().from(shopCrateGift)
			.where(and(eq(shopCrateGift.id, params.giftId), eq(shopCrateGift.recipientId, userId))).for('update');
		if (!gift) throw error(404, 'Gift not found');
		if (gift.openedAt) throw error(409, 'This gift was already opened');
		if (!Object.hasOwn(CRATE_TIERS, gift.tier)) throw error(409, 'This crate is no longer available');
		const receipt = await settleCrates(tx, wallet, CRATE_TIERS[gift.tier as CrateTierId], gift.quantity, 0);
		await tx.update(shopCrateGift).set({ openedAt: new Date() }).where(eq(shopCrateGift.id, gift.id));
		return receipt;
	});

	void checkAndAwardAchievements(userId, ['shop'], { cratesOpened: result.cratesOpened });
	return json(result);
};
