import { error, json } from '@sveltejs/kit';
import { and, eq, inArray } from 'drizzle-orm';
import { ACHIEVEMENTS_MAP } from '$lib/data/achievements';
import { NAME_COLOR_CATALOG } from '$lib/data/shop-catalog';
import { requireAdmin } from '$lib/server/admin';
import { db } from '$lib/server/db';
import { botProfile, user, userAchievement, userInventory } from '$lib/server/db/schema';
import type { RequestHandler } from './$types';

type UserUpdates = Partial<
	Pick<
		typeof user.$inferInsert,
		| 'name'
		| 'email'
		| 'emailVerified'
		| 'image'
		| 'isAdmin'
		| 'isBanned'
		| 'isBot'
		| 'banReason'
		| 'baseCurrencyBalance'
		| 'bio'
		| 'username'
		| 'volumeMaster'
		| 'volumeMuted'
		| 'lastRewardClaim'
		| 'totalRewardsClaimed'
		| 'loginStreak'
		| 'prestigeLevel'
		| 'arcadeLosses'
		| 'arcadeWins'
		| 'totalArcadeGamesPlayed'
		| 'arcadeWinStreak'
		| 'arcadeBestWinStreak'
		| 'totalArcadeWagered'
		| 'cratesOpened'
		| 'halloweenBadge2025'
		| 'gems'
		| 'nameColor'
		| 'founderBadge'
		| 'disableMentions'
	>
>;

const DECIMAL_PATTERN = /^\d{1,22}(?:\.\d{1,8})?$/;
const INTEGER_PATTERN = /^\d{1,9}$/;

function parseDecimal(value: unknown, field: string): string {
	if (
		typeof value !== 'string' ||
		!DECIMAL_PATTERN.test(value) ||
		!Number.isFinite(Number(value))
	) {
		throw error(400, `${field} must be a non-negative number with at most 8 decimal places`);
	}
	return value;
}

function parseInteger(value: unknown, field: string, maximum = 999_999_999): number {
	const parsed =
		typeof value === 'number'
			? value
			: typeof value === 'string' && INTEGER_PATTERN.test(value)
				? Number(value)
				: NaN;
	if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > maximum) {
		throw error(400, `${field} must be a whole number between 0 and ${maximum}`);
	}
	return parsed;
}

function parseBoolean(value: unknown, field: string): boolean {
	if (typeof value !== 'boolean') throw error(400, `${field} must be a boolean`);
	return value;
}

function parseText(
	value: unknown,
	field: string,
	maximum: number,
	nullable = false
): string | null {
	if (nullable && (value === null || value === '')) return null;
	if (typeof value !== 'string' || value.length > maximum) {
		throw error(400, `${field} must be text no longer than ${maximum} characters`);
	}
	return value;
}

function parseIds(value: unknown, field: string): string[] {
	if (
		!Array.isArray(value) ||
		value.length > 100 ||
		value.some((entry) => typeof entry !== 'string')
	) {
		throw error(400, `${field} must be an array of at most 100 strings`);
	}
	return [...new Set(value as string[])];
}

export const GET: RequestHandler = async ({ params, request }) => {
	await requireAdmin(request);
	if (!/^\d+$/.test(params.userId)) throw error(400, 'Invalid user ID');
	const userId = Number(params.userId);
	if (!Number.isSafeInteger(userId) || userId <= 0) throw error(400, 'Invalid user ID');

	const [targetUser] = await db.select().from(user).where(eq(user.id, userId)).limit(1);
	if (!targetUser) throw error(404, 'User not found');

	const [achievements, inventory] = await Promise.all([
		db
			.select({ id: userAchievement.achievementId, claimed: userAchievement.claimed })
			.from(userAchievement)
			.where(eq(userAchievement.userId, userId)),
		db
			.select({ type: userInventory.itemType, key: userInventory.itemKey })
			.from(userInventory)
			.where(eq(userInventory.userId, userId))
	]);

	return json({
		user: targetUser,
		achievements,
		inventory
	});
};

export const PATCH: RequestHandler = async ({ params, request }) => {
	await requireAdmin(request);
	if (!/^\d+$/.test(params.userId)) throw error(400, 'Invalid user ID');
	const userId = Number(params.userId);
	if (!Number.isSafeInteger(userId) || userId <= 0) throw error(400, 'Invalid user ID');

	const body: unknown = await request.json().catch(() => null);
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		throw error(400, 'Invalid request');
	}
	const input = body as Record<string, unknown>;
	const rawUpdates = input.updates;
	if (!rawUpdates || typeof rawUpdates !== 'object' || Array.isArray(rawUpdates)) {
		throw error(400, 'Updates must be an object');
	}
	const values = rawUpdates as Record<string, unknown>;
	const updates: UserUpdates = {};

	for (const [field, value] of Object.entries(values)) {
		switch (field) {
			case 'name': {
				const parsed = parseText(value, field, 255);
				if (!parsed?.trim() || /[\u0000-\u001f]/.test(parsed)) {
					throw error(400, 'Name must contain printable text');
				}
				updates.name = parsed;
				break;
			}
			case 'email': {
				const parsed = parseText(value, field, 254);
				if (!parsed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parsed)) {
					throw error(400, 'Enter a valid email address');
				}
				updates.email = parsed;
				break;
			}
			case 'emailVerified':
				updates.emailVerified = parseBoolean(value, field);
				break;
			case 'image': {
				const parsed = parseText(value, field, 2048, true);
				if (
					parsed &&
					!/^https:\/\//i.test(parsed) &&
					!(parsed.startsWith('/') && !parsed.startsWith('//') && !parsed.includes('..')) &&
					!/^(avatars|coins)\/[A-Za-z0-9._/-]+$/.test(parsed)
				) {
					throw error(400, 'Image must be a local path, stored image key, or HTTPS URL');
				}
				updates.image = parsed;
				break;
			}
			case 'isAdmin':
				updates.isAdmin = parseBoolean(value, field);
				break;
			case 'isBanned':
				updates.isBanned = parseBoolean(value, field);
				break;
			case 'isBot':
				updates.isBot = parseBoolean(value, field);
				break;
			case 'banReason':
				updates.banReason = parseText(value, field, 2000, true);
				break;
			case 'baseCurrencyBalance':
				updates.baseCurrencyBalance = parseDecimal(value, field);
				break;
			case 'bio':
				updates.bio = parseText(value, field, 160, true);
				break;
			case 'username': {
				const parsed = parseText(value, field, 30);
				if (!parsed || !/^[a-zA-Z0-9_]{3,30}$/.test(parsed) || /^\d+$/.test(parsed)) {
					throw error(400, 'Username must be 3-30 letters, numbers, or underscores');
				}
				updates.username = parsed.toLowerCase();
				break;
			}
			case 'volumeMaster': {
				const parsed = parseDecimal(value, field);
				if (Number(parsed) > 1) throw error(400, 'Volume must be between 0 and 1');
				updates.volumeMaster = parsed;
				break;
			}
			case 'volumeMuted':
				updates.volumeMuted = parseBoolean(value, field);
				break;
			case 'lastRewardClaim':
				if (value === null || value === '') updates.lastRewardClaim = null;
				else if (typeof value === 'string' && Number.isFinite(Date.parse(value))) {
					updates.lastRewardClaim = new Date(value);
				} else throw error(400, 'Reward claim date must be a valid date or empty');
				break;
			case 'totalRewardsClaimed':
				updates.totalRewardsClaimed = parseDecimal(value, field);
				break;
			case 'loginStreak':
				updates.loginStreak = parseInteger(value, field);
				break;
			case 'prestigeLevel':
				updates.prestigeLevel = parseInteger(value, field, 5);
				break;
			case 'arcadeLosses':
				updates.arcadeLosses = parseDecimal(value, field);
				break;
			case 'arcadeWins':
				updates.arcadeWins = parseDecimal(value, field);
				break;
			case 'totalArcadeGamesPlayed':
				updates.totalArcadeGamesPlayed = parseInteger(value, field);
				break;
			case 'arcadeWinStreak':
				updates.arcadeWinStreak = parseInteger(value, field);
				break;
			case 'arcadeBestWinStreak':
				updates.arcadeBestWinStreak = parseInteger(value, field);
				break;
			case 'totalArcadeWagered':
				updates.totalArcadeWagered = parseDecimal(value, field);
				break;
			case 'cratesOpened':
				updates.cratesOpened = parseInteger(value, field);
				break;
			case 'halloweenBadge2025':
				updates.halloweenBadge2025 = parseBoolean(value, field);
				break;
			case 'gems':
				updates.gems = parseInteger(value, field);
				break;
			case 'nameColor': {
				const parsed = parseText(value, field, 100, true);
				if (parsed && !NAME_COLOR_CATALOG.some((item) => item.key === parsed)) {
					throw error(400, 'Name color must be a known cosmetic or empty');
				}
				updates.nameColor = parsed;
				break;
			}
			case 'founderBadge':
				updates.founderBadge = parseBoolean(value, field);
				break;
			case 'disableMentions':
				updates.disableMentions = parseBoolean(value, field);
				break;
			default:
				throw error(400, `The ${field} field cannot be edited`);
		}
	}

	const grantAchievements = parseIds(input.grantAchievements ?? [], 'grantAchievements');
	const revokeAchievements = parseIds(input.revokeAchievements ?? [], 'revokeAchievements');
	const grantColors = parseIds(input.grantColors ?? [], 'grantColors');
	const revokeColors = parseIds(input.revokeColors ?? [], 'revokeColors');
	if (
		grantAchievements.some((id) => revokeAchievements.includes(id)) ||
		grantColors.some((key) => revokeColors.includes(key))
	) {
		throw error(400, 'Grant and revoke lists cannot contain the same item');
	}

	for (const achievementId of [...grantAchievements, ...revokeAchievements]) {
		if (!Object.hasOwn(ACHIEVEMENTS_MAP, achievementId)) {
			throw error(400, `Unknown achievement: ${achievementId}`);
		}
	}
	for (const colorKey of [...grantColors, ...revokeColors]) {
		if (!NAME_COLOR_CATALOG.some((item) => item.key === colorKey)) {
			throw error(400, `Unknown name color: ${colorKey}`);
		}
	}
	if (
		Object.keys(updates).length === 0 &&
		grantAchievements.length === 0 &&
		revokeAchievements.length === 0 &&
		grantColors.length === 0 &&
		revokeColors.length === 0
	) {
		throw error(400, 'No changes were provided');
	}

	await db.transaction(async (tx) => {
		const [targetUser] = await tx
			.select({ id: user.id })
			.from(user)
			.where(eq(user.id, userId))
			.for('update')
			.limit(1);
		if (!targetUser) throw error(404, 'User not found');

		if (Object.keys(updates).length > 0) {
			await tx
				.update(user)
				.set({ ...updates, updatedAt: new Date() })
				.where(eq(user.id, userId));
		}
		if (updates.isBot === true) {
			await tx.insert(botProfile).values({ userId }).onConflictDoNothing();
		} else if (updates.isBot === false) {
			await tx.delete(botProfile).where(eq(botProfile.userId, userId));
		}
		if (grantAchievements.length > 0) {
			await tx
				.insert(userAchievement)
				.values(grantAchievements.map((achievementId) => ({ userId, achievementId })))
				.onConflictDoNothing();
		}
		if (revokeAchievements.length > 0) {
			await tx
				.delete(userAchievement)
				.where(
					and(
						eq(userAchievement.userId, userId),
						inArray(userAchievement.achievementId, revokeAchievements)
					)
				);
		}
		if (grantColors.length > 0) {
			await tx
				.insert(userInventory)
				.values(grantColors.map((itemKey) => ({ userId, itemType: 'namecolor' as const, itemKey })))
				.onConflictDoNothing();
		}
		if (revokeColors.length > 0) {
			await tx
				.delete(userInventory)
				.where(
					and(
						eq(userInventory.userId, userId),
						eq(userInventory.itemType, 'namecolor'),
						inArray(userInventory.itemKey, revokeColors)
					)
				);
		}
	});

	return json({ success: true });
};
