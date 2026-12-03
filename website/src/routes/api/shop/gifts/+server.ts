import { auth } from '$lib/auth';
import { CRATE_TIERS, MAX_CRATE_BATCH, type CrateTierId } from '$lib/data/shop-catalog';
import { db } from '$lib/server/db';
import { notifications, shopCrateGift, user, userBlock } from '$lib/server/db/schema';
import { publishNotification } from '$lib/server/notification';
import { isCrateGiftId } from '$lib/server/shop-crates';
import { error, json } from '@sveltejs/kit';
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { RequestHandler } from './$types';

async function authenticatedId(request: Request) {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) throw error(401, 'Sign in to use shop gifts');
	return Number(session.user.id);
}

export const GET: RequestHandler = async ({ request }) => {
	const recipientId = await authenticatedId(request);
	const gifts = await db.select({
		id: shopCrateGift.id, tier: shopCrateGift.tier, quantity: shopCrateGift.quantity, createdAt: shopCrateGift.createdAt,
		sender: { name: user.name, username: user.username }
	}).from(shopCrateGift).leftJoin(user, eq(user.id, shopCrateGift.senderId))
		.where(and(eq(shopCrateGift.recipientId, recipientId), isNull(shopCrateGift.openedAt)))
		.orderBy(desc(shopCrateGift.createdAt), shopCrateGift.id).limit(100);
	return json({ gifts });
};

export const POST: RequestHandler = async ({ request }) => {
	const senderId = await authenticatedId(request);
	const body = await request.json().catch(() => null);
	const { id: requestId, recipientId, tier: tierId, count } = body ?? {};
	if (!isCrateGiftId(requestId)) throw error(400, 'A valid gift request ID is required');
	if (!Number.isInteger(recipientId) || recipientId < 1 || recipientId > 2147483647 || recipientId === senderId) {
		throw error(400, 'Choose another player to receive this gift');
	}
	if (typeof tierId !== 'string' || !Object.hasOwn(CRATE_TIERS, tierId)) throw error(400, 'Invalid crate tier');
	if (!Number.isInteger(count) || count < 1 || count > MAX_CRATE_BATCH) {
		throw error(400, `Choose between 1 and ${MAX_CRATE_BATCH} crates`);
	}

	const id = requestId.toLowerCase();
	const tier = CRATE_TIERS[tierId as CrateTierId];
	const cost = tier.cost * count;
	const title = 'New shop gift';
	const message = `You received ${count} × ${tier.label}. Open your gift in the Shop.`;
	const link = '/shop?tab=gifts';

	const result = await db.transaction(async tx => {
		// The same lock order applies when two players are sending gifts to each other.
		const accounts = await tx.select({
			id: user.id, username: user.username, name: user.name, gems: user.gems, isBot: user.isBot, isBanned: user.isBanned
		}).from(user).where(inArray(user.id, [senderId, recipientId])).orderBy(user.id).for('update');
		const sender = accounts.find(account => account.id === senderId);
		const recipient = accounts.find(account => account.id === recipientId);
		if (!sender || sender.isBot || sender.isBanned) throw error(403, 'Only active player accounts can send gifts');
		if (!recipient || recipient.isBot || recipient.isBanned) throw error(404, 'This player cannot receive gifts');

		const delivery = { id, recipient: { id: recipient.id, username: recipient.username, name: recipient.name } };
		const [existing] = await tx.select().from(shopCrateGift).where(eq(shopCrateGift.id, id));
		if (existing) {
			if (existing.senderId !== senderId || existing.recipientId !== recipientId || existing.tier !== tierId || existing.quantity !== count) {
				throw error(409, 'This gift request ID is already in use');
			}
			return { ...delivery, newGems: sender.gems, created: false };
		}

		const [block] = await tx.select({ id: userBlock.id }).from(userBlock).where(or(
			and(eq(userBlock.blockerId, senderId), eq(userBlock.blockedId, recipientId)),
			and(eq(userBlock.blockerId, recipientId), eq(userBlock.blockedId, senderId))
		)).limit(1);
		if (block) throw error(403, 'This player cannot receive gifts from you');
		if (sender.gems < cost) throw error(400, `You need ${cost} gems to send this gift`);

		const [gift] = await tx.insert(shopCrateGift).values({ id, senderId, recipientId, tier: tierId, quantity: count })
			.onConflictDoNothing().returning({ id: shopCrateGift.id });
		if (!gift) throw error(409, 'This gift request ID is already in use');
		const newGems = sender.gems - cost;
		await tx.update(user).set({ gems: newGems, updatedAt: new Date() }).where(eq(user.id, senderId));
		await tx.insert(notifications).values({ userId: recipientId, type: 'SYSTEM', title, message, link });
		return { ...delivery, newGems, created: true };
	});

	const { created, ...delivery } = result;
	if (created) void publishNotification(String(recipientId), 'SYSTEM', title, message, link);
	return json(delivery, { status: created ? 201 : 200 });
};
