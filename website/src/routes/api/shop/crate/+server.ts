import { auth } from '$lib/auth';
import { db } from '$lib/server/db';
import { user, userInventory } from '$lib/server/db/schema';
import { eq, and, sql } from 'drizzle-orm';
import { json, error } from '@sveltejs/kit';
import { CRATE_TIERS, getRewardItems } from '$lib/data/shop-catalog';
import type { Rarity, CrateTierId, CrateRewardTier } from '$lib/data/shop-catalog';
import type { RequestHandler } from './$types';
import { checkAndAwardAchievements } from '$lib/server/achievements';

function rollCrate(rewards: CrateRewardTier[]): { tierIndex: number } {
	const totalWeight = rewards.reduce((s, r) => s + r.weight, 0);
	const roll = Math.floor(Math.random() * totalWeight);
	let cumulative = 0;
	for (let i = 0; i < rewards.length; i++) {
		cumulative += rewards[i].weight;
		if (roll < cumulative) return { tierIndex: i };
	}
	return { tierIndex: 0 };
}

function randomItemByRarity(
	catalog: ReturnType<typeof getRewardItems>,
	rarity: Rarity,
	ownedKeys: string[]
): { key: string; actualRarity: Rarity } | null {
	// Try the requested rarity first
	const pool = catalog.filter((c) => c.rarity === rarity && !ownedKeys.includes(c.key));
	if (pool.length > 0) {
		return { key: pool[Math.floor(Math.random() * pool.length)].key, actualRarity: rarity };
	}

	// If all colors of the target rarity are owned, try other rarities (epic > rare > legendary > uncommon)
	const fallbackOrder: Rarity[] = ['epic', 'rare', 'legendary', 'uncommon'];
	for (const fallbackRarity of fallbackOrder) {
		if (fallbackRarity === rarity) continue;
		const fallbackPool = catalog.filter(
			(c) => c.rarity === fallbackRarity && !ownedKeys.includes(c.key)
		);
		if (fallbackPool.length > 0) {
			return {
				key: fallbackPool[Math.floor(Math.random() * fallbackPool.length)].key,
				actualRarity: fallbackRarity
			};
		}
	}

	return null;
}

function randomInRange(min: number, max: number): number {
	return Math.random() * (max - min) + min;
}

export const POST: RequestHandler = async ({ request }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) throw error(401, 'Unauthorized');

	const userId = Number(session.user.id);
	const body = await request.json().catch(() => null);
	const tierId = body?.tier ?? 'standard';

	if (typeof tierId !== 'string' || !Object.hasOwn(CRATE_TIERS, tierId)) {
		return json({ error: 'Invalid crate tier' }, { status: 400 });
	}

	const lootboxTier = CRATE_TIERS[tierId as CrateTierId];

	const result = await db.transaction(async (tx) => {
		const [userData] = await tx
			.select({
				gems: user.gems,
				baseCurrencyBalance: user.baseCurrencyBalance,
				cratesOpened: user.cratesOpened
			})
			.from(user)
			.where(eq(user.id, userId))
			.for('update')
			.limit(1);

		if (!userData) throw new Error('User not found');
		if (userData.gems < lootboxTier.cost)
			return { error: `Not enough Gems. Need ${lootboxTier.cost} Gems to open.` };

		const { tierIndex } = rollCrate(lootboxTier.rewards);
		const reward = lootboxTier.rewards[tierIndex];

		await tx
			.update(user)
			.set({
				gems: sql`${user.gems} - ${lootboxTier.cost}`,
				cratesOpened: sql`${user.cratesOpened} + 1`,
				updatedAt: new Date()
			})
			.where(eq(user.id, userId));

		if (reward.type === 'buss') {
			const bussAmount = parseFloat(randomInRange(reward.min, reward.max).toFixed(2));
			await tx
				.update(user)
				.set({
					baseCurrencyBalance: sql`${user.baseCurrencyBalance} + ${bussAmount}`,
					updatedAt: new Date()
				})
				.where(eq(user.id, userId));
			return {
				reward: { type: 'buss' as const, bussAmount },
				newGems: userData.gems - lootboxTier.cost,
				cratesOpened: userData.cratesOpened + 1
			};
		}

		const itemType = reward.type === 'color' ? 'namecolor' : reward.type;
		const catalog = getRewardItems(reward.type);
		const ownedItems = await tx.query.userInventory.findMany({
			where: and(eq(userInventory.userId, userId), eq(userInventory.itemType, itemType)),
			columns: { itemKey: true }
		});
		const itemResult = randomItemByRarity(catalog, reward.rarity!, ownedItems.map((item) => item.itemKey));
		const bussConsolation = reward.min;

		if (itemResult) {
			await tx
				.insert(userInventory)
				.values({ userId, itemType, itemKey: itemResult.key })
				.onConflictDoNothing();
		}

		await tx
			.update(user)
			.set({
				baseCurrencyBalance: sql`${user.baseCurrencyBalance} + ${bussConsolation}`,
				updatedAt: new Date()
			})
			.where(eq(user.id, userId));

		const item = catalog.find((item) => item.key === itemResult?.key);
		return {
			reward: {
				type: reward.type === 'color' ? 'color' as const : 'cosmetic' as const,
				itemType,
				itemKey: item?.key ?? null,
				itemLabel: item?.label ?? null,
				...(reward.type === 'color' && { colorKey: item?.key ?? null, colorLabel: item?.label ?? null }),
				colorRarity: itemResult?.actualRarity ?? reward.rarity,
				bussAmount: bussConsolation,
				alreadyOwned: !itemResult
			},
			newGems: userData.gems - lootboxTier.cost,
			cratesOpened: userData.cratesOpened + 1
		};
	});

	if ('error' in result) {
		return json({ error: result.error }, { status: 400 });
	}

	void checkAndAwardAchievements(userId, ['shop'], { cratesOpened: result.cratesOpened });

	return json(result);
};
