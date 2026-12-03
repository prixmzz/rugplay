import { error, json } from '@sveltejs/kit';
import { and, asc, count, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { coin, transaction, user, userPortfolio } from '$lib/server/db/schema';
import { holdingValue } from '$lib/server/market-value';
import { redis } from '$lib/server/redis';

type Actor = 'all' | 'player' | 'bot';
const ROWS = 10;
const identity = {
	userId: user.id, username: user.username, name: user.name, image: user.image,
	nameColor: user.nameColor, founderBadge: user.founderBadge, isBot: user.isBot
};
const totalHoldingsValue = sql<number>`coalesce(sum(${holdingValue}), 0)`.mapWith(Number);

function accountScope(actor: Actor) {
	return and(sql`${user.isBanned} is not true`, actor === 'all' ? undefined : eq(user.isBot, actor === 'bot'));
}

async function getWalletBoard(actor: Actor, cashOnly: boolean) {
	const scope = accountScope(actor);
	const richest = db.select({ id: user.id }).from(user).where(scope)
		.orderBy(desc(user.baseCurrencyBalance), asc(user.id)).limit(ROWS);
	const rows = await db.select({
		...identity, baseCurrencyBalance: user.baseCurrencyBalance, coinValue: totalHoldingsValue
	}).from(user).leftJoin(userPortfolio, eq(userPortfolio.userId, user.id)).leftJoin(coin, eq(coin.id, userPortfolio.coinId))
		.where(cashOnly ? inArray(user.id, richest) : scope)
		.groupBy(user.id)
		.orderBy(desc(cashOnly ? user.baseCurrencyBalance : sql`${user.baseCurrencyBalance} + ${totalHoldingsValue}`), asc(user.id))
		.limit(ROWS);

	return rows.map(row => {
		const baseCurrencyBalance = Number(row.baseCurrencyBalance);
		const totalPortfolioValue = baseCurrencyBalance + row.coinValue;
		return { ...row, baseCurrencyBalance, totalPortfolioValue, liquidityRatio: totalPortfolioValue > 0 ? baseCurrencyBalance / totalPortfolioValue : 0 };
	});
}

async function getDailyBoards(actor: Actor, since: Date) {
	const flows = db.$with('daily_coin_flows').as(db.select({
		userId: transaction.userId,
		coinId: transaction.coinId,
		bought: sql`coalesce(sum(${transaction.totalBaseCurrencyAmount}) filter (where ${transaction.type} = 'BUY'), 0)`.as('bought'),
		sold: sql`coalesce(sum(${transaction.totalBaseCurrencyAmount}) filter (where ${transaction.type} = 'SELL'), 0)`.as('sold'),
		netQuantity: sql`sum(case when ${transaction.type} = 'BUY' then ${transaction.quantity} else -${transaction.quantity} end)`.as('net_quantity')
	}).from(transaction)
		.where(and(gte(transaction.timestamp, since), inArray(transaction.type, ['BUY', 'SELL'])))
		.groupBy(transaction.userId, transaction.coinId));
	const totals = await db.with(flows).select({
		...identity,
		totalBought: sql<number>`sum(${flows.bought})`.mapWith(Number),
		totalSold: sql<number>`sum(${flows.sold})`.mapWith(Number),
		currentValue: sql<number>`sum(greatest(${flows.netQuantity}, 0) * ${coin.currentPrice})`.mapWith(Number)
	}).from(flows).innerJoin(user, eq(user.id, flows.userId)).innerJoin(coin, eq(coin.id, flows.coinId))
		.where(accountScope(actor)).groupBy(user.id);

	const topRugpullers = totals.map(row => ({ ...row, totalExtracted: row.totalSold - row.totalBought }))
		.filter(row => row.totalExtracted > 0)
		.sort((a, b) => b.totalExtracted - a.totalExtracted || a.userId - b.userId).slice(0, ROWS);
	const biggestLosers = totals.map(row => ({
		...row, moneySpent: row.totalBought, moneyReceived: row.totalSold,
		totalLoss: row.totalBought - row.totalSold - row.currentValue
	})).filter(row => row.totalLoss > 0)
		.sort((a, b) => b.totalLoss - a.totalLoss || a.userId - b.userId).slice(0, ROWS);
	return { topRugpullers, biggestLosers };
}

async function getLeaderboard(actor: Actor) {
	const cacheKey = `leaderboard:data:v3:${actor}`;
	try {
		const cached = await redis.get(cacheKey);
		if (cached) return JSON.parse(cached);
	} catch (cause) {
		console.error('Leaderboard cache read failed:', cause);
	}
	const now = new Date();
	const [cashKings, paperMillionaires, daily] = await Promise.all([
		getWalletBoard(actor, true), getWalletBoard(actor, false),
		getDailyBoards(actor, new Date(now.getTime() - 86_400_000))
	]);
	const payload = { asOf: now.toISOString(), cashKings, paperMillionaires, ...daily };
	void redis.set(cacheKey, JSON.stringify(payload), { EX: 60 }).catch(cause => console.error('Leaderboard cache write failed:', cause));
	return payload;
}

async function searchAccounts(term: string, actor: Actor, limit: number, offset: number) {
	const escaped = term.replace(/[\\%_]/g, '\\$&');
	const contains = `%${escaped}%`;
	const prefix = `${escaped}%`;
	const matches = and(accountScope(actor), or(ilike(user.username, contains), ilike(user.name, contains)));
	const accounts = db.select().from(user).where(matches).orderBy(
		sql`case
			when lower(${user.username}) = lower(${term}) then 0 when lower(${user.name}) = lower(${term}) then 1
			when ${user.username} ilike ${prefix} then 2 when ${user.name} ilike ${prefix} then 3 else 4 end`,
		asc(user.username)
	).limit(limit).offset(offset);
	const [page, [total]] = await Promise.all([accounts, db.select({ count: count() }).from(user).where(matches)]);
	if (!page.length) return { results: [], total: total.count };

	const positions = await db.select({ userId: userPortfolio.userId, coinValue: totalHoldingsValue })
		.from(userPortfolio).innerJoin(coin, eq(userPortfolio.coinId, coin.id))
		.where(inArray(userPortfolio.userId, page.map(account => account.id))).groupBy(userPortfolio.userId);
	const values = new Map(positions.map(row => [row.userId, row.coinValue]));
	const results = page.map(({ id, name, username, image, nameColor, founderBadge, bio, isBot, createdAt, baseCurrencyBalance }) => {
		const coinValue = values.get(id) ?? 0;
		return { id, name, username, image, nameColor, founderBadge, bio, isBot, createdAt, baseCurrencyBalance, coinValue, totalPortfolioValue: Number(baseCurrencyBalance) + coinValue };
	});
	return { results, total: total.count };
}

export async function GET({ url }) {
	const scope = url.searchParams.get('actor');
	const actor = scope === 'player' || scope === 'bot' ? scope : 'all';
	const search = url.searchParams.get('search')?.trim().replace(/^@/, '').slice(0, 60);
	try {
		if (search) {
			const limit = Math.max(1, Math.min(25, parseInt(url.searchParams.get('limit') ?? '', 10) || 9));
			const rawOffset = Number(url.searchParams.get('offset') ?? 0);
			const offset = Number.isSafeInteger(rawOffset) && rawOffset > 0 ? rawOffset : 0;
			return json(await searchAccounts(search, actor, limit, offset));
		}
		return json(await getLeaderboard(actor));
	} catch (cause) {
		console.error('Failed to load leaderboard:', cause);
		throw error(500, 'Could not load the leaderboard');
	}
}
