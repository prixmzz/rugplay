import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { db } from '$lib/server/db';
import { user, userInventory } from '$lib/server/db/schema';
import { getRewardItems, type CrateReward, type CrateTier } from '$lib/data/shop-catalog';
import { formatTradeAmount, MAX_TRADE_UNITS, parseTradeAmount } from '$lib/utils/swap';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const crateWallet = {
	id: user.id, gems: user.gems, cash: user.baseCurrencyBalance, opened: user.cratesOpened
};

export function isCrateGiftId(value: unknown): value is string {
	return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

function rollCrate(tier: CrateTier, owned: Set<string>): CrateReward {
	let roll = Math.random() * tier.rewards.reduce((total, entry) => total + entry.weight, 0);
	const reward = tier.rewards.find(entry => (roll -= entry.weight) < 0) ?? tier.rewards[0];
	if (reward.type === 'cash') {
		return { type: 'cash', cashAmount: Number((reward.min + Math.random() * (reward.max - reward.min)).toFixed(2)) };
	}

	const itemType = reward.type === 'color' ? 'namecolor' : reward.type;
	const catalog = getRewardItems(reward.type).filter(item => !owned.has(`${itemType}:${item.key}`));
	const rarityOrder = [reward.rarity, 'epic', 'rare', 'legendary', 'uncommon'];
	const rarity = rarityOrder.find(value => catalog.some(item => item.rarity === value));
	const choices = catalog.filter(item => item.rarity === rarity);
	const item = choices[Math.floor(Math.random() * choices.length)];
	if (item) owned.add(`${itemType}:${item.key}`);
	return {
		type: reward.type === 'color' ? 'color' : 'cosmetic',
		itemType,
		itemKey: item?.key ?? null,
		itemLabel: item?.label ?? null,
		...(reward.type === 'color' && { colorKey: item?.key ?? null, colorLabel: item?.label ?? null }),
		colorRarity: item?.rarity ?? reward.rarity,
		cashAmount: reward.min,
		alreadyOwned: !item
	};
}

// The caller holds the recipient's wallet row lock for the whole transaction.
export async function settleCrates(
	tx: Transaction, wallet: { id: number; gems: number; cash: string; opened: number },
	tier: CrateTier, count: number, gemCost: number
) {
	const inventory = await tx.select({ type: userInventory.itemType, key: userInventory.itemKey })
		.from(userInventory).where(eq(userInventory.userId, wallet.id));
	const owned = new Set(inventory.map(item => `${item.type}:${item.key}`));
	const rewards = Array.from({ length: count }, () => rollCrate(tier, owned));
	const winnings = rewards.reduce((sum, reward) => sum + parseTradeAmount(reward.cashAmount)!, 0n);
	const balance = parseTradeAmount(wallet.cash);
	if (balance === null || balance + winnings > MAX_TRADE_UNITS) throw error(400, 'This would exceed the wallet limit');

	const drops = rewards.flatMap(({ itemType, itemKey }) => itemType && itemKey
		? [{ userId: wallet.id, itemType, itemKey }]
		: []);
	if (drops.length) await tx.insert(userInventory).values(drops).onConflictDoNothing();
	const newGems = wallet.gems - gemCost;
	const cratesOpened = wallet.opened + count;
	await tx.update(user).set({
		gems: newGems, cratesOpened, baseCurrencyBalance: formatTradeAmount(balance + winnings), updatedAt: new Date()
	}).where(eq(user.id, wallet.id));

	return { reward: rewards[0], rewards, totalCash: formatTradeAmount(winnings), newGems, cratesOpened };
}
