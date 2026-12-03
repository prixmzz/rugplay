import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { customBadge, user, userCustomBadge } from '$lib/server/db/schema';
import { requireAdmin } from '$lib/server/admin';
import { getAssignedBadges } from '$lib/server/custom-badges';
import type { RequestHandler } from './$types';

function userIdFrom(value: string) {
	const id = Number(value);
	if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw error(400, 'Invalid user ID');
	return id;
}

export const GET: RequestHandler = async ({ request, params }) => {
	await requireAdmin(request);
	const [badges, assigned] = await Promise.all([
		db.select().from(customBadge).orderBy(customBadge.name),
		getAssignedBadges(userIdFrom(params.userId))
	]);
	return json({ badges, assigned });
};

export const PATCH: RequestHandler = async ({ request, params }) => {
	await requireAdmin(request);
	const userId = userIdFrom(params.userId);
	const body = await request.json().catch(() => null);
	if (!Number.isInteger(body?.badgeId) || body.badgeId < 1 || body.badgeId > 2147483647 || typeof body.assigned !== 'boolean') {
		throw error(400, 'Invalid badge assignment');
	}
	const badgeId = body.badgeId as number;
	const assigned = body.assigned as boolean;
	await db.transaction(async (tx) => {
		const [account] = await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('key share');
		const [badge] = await tx.select({ id: customBadge.id }).from(customBadge).where(eq(customBadge.id, badgeId)).for('key share');
		if (!account || !badge) throw error(404, 'User or badge not found');
		if (assigned) await tx.insert(userCustomBadge).values({ userId, badgeId }).onConflictDoNothing();
		else await tx.delete(userCustomBadge).where(and(eq(userCustomBadge.userId, userId), eq(userCustomBadge.badgeId, badgeId)));
	});
	return json({ success: true });
};
