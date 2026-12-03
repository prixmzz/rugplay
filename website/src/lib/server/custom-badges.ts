import { eq, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { coin, customBadge, seasonParticipant, transaction, user, userCustomBadge } from '$lib/server/db/schema';
import type { CustomBadge } from '$lib/types/user-profile';

export function getAssignedBadges(userId: number) {
	return db.select().from(userCustomBadge).innerJoin(customBadge, eq(customBadge.id, userCustomBadge.badgeId))
		.where(eq(userCustomBadge.userId, userId)).orderBy(customBadge.name)
		.then(rows => rows.map(row => row.custom_badge));
}

export async function getProfileBadges(userId: number): Promise<CustomBadge[]> {
	const [assigned, [activity]] = await Promise.all([
		getAssignedBadges(userId),
		db.select({
			isBot: user.isBot,
			arcadeGames: user.totalArcadeGamesPlayed,
			crates: user.cratesOpened,
			trades: sql<number>`(select count(*)::int from ${transaction} where user_id = ${userId} and type in ('BUY', 'SELL'))`,
			creator: sql<boolean>`exists (select 1 from ${coin} where creator_id = ${userId})`,
			ranked: sql<boolean>`exists (select 1 from ${seasonParticipant} where user_id = ${userId})`
		}).from(user).where(eq(user.id, userId))
	]);
	if (!activity || activity.isBot) return assigned;

	const automatic: Array<CustomBadge & { earned: boolean }> = [
		{ id: -1, name: 'First Swap', icon: 'lucide:trend', color: '#22c55e', description: 'Completed a trade.', earned: activity.trades >= 1 },
		{ id: -2, name: 'Market Regular', icon: 'lucide:zap', color: '#f59e0b', description: 'Completed 25 trades.', earned: activity.trades >= 25 },
		{ id: -3, name: 'Trading Veteran', icon: 'lucide:medal', color: '#eab308', description: 'Completed 100 trades.', earned: activity.trades >= 100 },
		{ id: -4, name: 'Coin Creator', icon: 'lucide:rocket', color: '#6366f1', description: 'Launched a coin.', earned: activity.creator },
		{ id: -5, name: 'Arcade Regular', icon: 'lucide:gamepad', color: '#ec4899', description: 'Completed 10 arcade games.', earned: activity.arcadeGames >= 10 },
		{ id: -6, name: 'Collector', icon: 'lucide:box', color: '#8b5cf6', description: 'Opened 10 crates.', earned: activity.crates >= 10 },
		{ id: -7, name: 'Crate Enthusiast', icon: 'lucide:gem', color: '#38bdf8', description: 'Opened 50 crates.', earned: activity.crates >= 50 },
		{ id: -8, name: 'Ranked Player', icon: 'lucide:trophy', color: '#f97316', description: 'Entered a ranked season.', earned: activity.ranked }
	];
	return [...assigned, ...automatic.filter(badge => badge.earned).map(({ earned, ...badge }) => ({ ...badge, automatic: true }))];
}
