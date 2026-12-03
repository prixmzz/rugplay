import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { customBadge, userCustomBadge } from '$lib/server/db/schema';

export function getAssignedBadges(userId: number) {
	return db.select({ id: customBadge.id, name: customBadge.name, description: customBadge.description, icon: customBadge.icon, color: customBadge.color })
		.from(userCustomBadge).innerJoin(customBadge, eq(customBadge.id, userCustomBadge.badgeId))
		.where(eq(userCustomBadge.userId, userId)).orderBy(customBadge.name);
}
