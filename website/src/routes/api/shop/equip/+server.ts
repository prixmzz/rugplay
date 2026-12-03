import { auth } from '$lib/auth';
import { db } from '$lib/server/db';
import { user, userInventory } from '$lib/server/db/schema';
import { eq, and } from 'drizzle-orm';
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) throw error(401, 'Unauthorized');

	const userId = Number(session.user.id);
	const { itemType, itemKey }: { itemType?: unknown; itemKey?: unknown } = (await request.json().catch(() => null)) ?? {};

	if (itemType !== 'namecolor' && itemType !== 'profiletitle' && itemType !== 'avatarframe') {
		return json({ error: 'Invalid item type' }, { status: 400 });
	}
	if (itemKey !== null && typeof itemKey !== 'string') throw error(400, 'Invalid item key');

	if (itemKey !== null) {
		const owned = await db.query.userInventory.findFirst({
			where: and(
				eq(userInventory.userId, userId),
				eq(userInventory.itemType, itemType),
				eq(userInventory.itemKey, itemKey),
			),
		});
		if (!owned) {
			return json({ error: 'You do not own this item' }, { status: 400 });
		}
	}

	const fields = { namecolor: { nameColor: itemKey }, profiletitle: { profileTitle: itemKey }, avatarframe: { avatarFrame: itemKey } };
	await db
		.update(user)
		.set({ ...fields[itemType], updatedAt: new Date() })
		.where(eq(user.id, userId));

	return json({ success: true });
};
