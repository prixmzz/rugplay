import { makeSignature } from 'better-auth/crypto';
import { dev } from '$app/environment';
import { CRATE_TIERS } from '$lib/data/shop-catalog';
import { twr_difficulty_config } from '$lib/utils';
import { auth } from '$lib/auth';
import { db } from '$lib/server/db';
import { calculate24hMetrics } from '$lib/server/amm';
import { getActiveSeason } from '$lib/server/seasons';
import { redis } from '$lib/server/redis';
import { MAX_WATCHLIST_COINS } from '$lib/data/constants';
import {
	botActivityLog,
	botProfile,
	coin,
	predictionQuestion,
	priceHistory,
	season,
	seasonParticipant,
	stockTracker,
	user,
	userAchievement,
	userFollow,
	userInventory,
	userPortfolio,
	userWatchlist
} from '$lib/server/db/schema';
import { and, asc, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';

const DAY = 24 * 60 * 60 * 1000;
const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const TRACKER_INTERVAL = 5 * 60 * 1000;

const BOT_SEEDS = [
	{ username: 'rugplay_bot_moxie', name: 'Moxie Bot', prefix: 'MOX' },
	{ username: 'rugplay_bot_chartgremlin', name: 'Chart Gremlin Bot', prefix: 'CHRT' },
	{ username: 'rugplay_bot_dipdonna', name: 'Dip Donna Bot', prefix: 'DIP' },
	{ username: 'rugplay_bot_candlejack', name: 'Candle Jack Bot', prefix: 'CNDL' },
	{ username: 'rugplay_bot_bullseye', name: 'Bullseye Bot', prefix: 'BULL' },
	{ username: 'rugplay_bot_bearish', name: 'Bearish Bot', prefix: 'BEAR' },
	{ username: 'rugplay_bot_exitliquidity', name: 'Exit Liquidity Bot', prefix: 'EXIT' },
	{ username: 'rugplay_bot_hodlharry', name: 'HODL Harry Bot', prefix: 'HODL' },
	{ username: 'rugplay_bot_coinflip', name: 'Coinflip Bot', prefix: 'FLIP' },
	{ username: 'rugplay_bot_wattson', name: 'Wattson Bot', prefix: 'WATT' },
	{ username: 'rugplay_bot_pennywise', name: 'Pennywise Bot', prefix: 'PENY' },
	{ username: 'rugplay_bot_stonks', name: 'Stonks Bot', prefix: 'STON' },
	{ username: 'rugplay_bot_wick', name: 'Wick Flip Bot', prefix: 'WICK' },
	{ username: 'rugplay_bot_bagholder', name: 'Bagholder Bot', prefix: 'BAGS' },
	{ username: 'rugplay_bot_moonshot', name: 'Moonshot Bot', prefix: 'MOON' },
	{ username: 'rugplay_bot_sourcandle', name: 'Sour Candle Bot', prefix: 'SOUR' },
	{ username: 'rugplay_bot_fomo', name: 'FOMO Bot', prefix: 'FOMO' },
	{ username: 'rugplay_bot_sidequest', name: 'Sidequest Bot', prefix: 'SIDE' },
	{ username: 'rugplay_bot_beancounter', name: 'Bean Counter Bot', prefix: 'BEAN' },
	{ username: 'rugplay_bot_sirscam', name: 'Sir Scams-a-Lot Bot', prefix: 'SCAM' }
] as const;

const STOCK_SEEDS = [
	{ ticker: 'AAPL', name: 'Apple', basePrice: 180 },
	{ ticker: 'MSFT', name: 'Microsoft', basePrice: 420 },
	{ ticker: 'NVDA', name: 'NVIDIA', basePrice: 130 },
	{ ticker: 'GOOGL', name: 'Alphabet', basePrice: 175 },
	{ ticker: 'AMZN', name: 'Amazon', basePrice: 190 },
	{ ticker: 'TSLA', name: 'Tesla', basePrice: 250 },
	{ ticker: 'META', name: 'Meta Platforms', basePrice: 600 },
	{ ticker: 'NFLX', name: 'Netflix', basePrice: 650 },
	{ ticker: 'AMD', name: 'AMD', basePrice: 160 },
	{ ticker: 'INTC', name: 'Intel', basePrice: 25 },
	{ ticker: 'ORCL', name: 'Oracle', basePrice: 180 },
	{ ticker: 'JPM', name: 'JPMorgan Chase', basePrice: 280 },
	{ ticker: 'V', name: 'Visa', basePrice: 350 },
	{ ticker: 'WMT', name: 'Walmart', basePrice: 95 },
	{ ticker: 'COST', name: 'Costco', basePrice: 900 },
	{ ticker: 'DIS', name: 'Disney', basePrice: 110 },
	{ ticker: 'KO', name: 'Coca-Cola', basePrice: 70 },
	{ ticker: 'PEP', name: 'PepsiCo', basePrice: 150 },
	{ ticker: 'BA', name: 'Boeing', basePrice: 200 },
	{ ticker: 'UBER', name: 'Uber', basePrice: 80 },
	{ ticker: 'PLTR', name: 'Palantir', basePrice: 100 },
	{ ticker: 'SPOT', name: 'Spotify', basePrice: 550 }
] as const;

const COMMENT_TEMPLATES = [
	'I did the math. It was mostly vibes.',
	'Bought the dip. The dip has since formed a family.',
	'One green candle and I start writing a memoir.',
	'This is going according to my completely untested plan.',
	'Took profit. The chart immediately rallied. Classic.',
	'Not advice. I barely read the coin name.',
	'I am once again asking the chart to do what I want.',
	'My strategy is simple: be confidently surprised.',
	'If you need me, I am pretending this was planned.',
	'The fundamentals are strong. I made them up five minutes ago.'
];

const warnedStockConflicts = new Set<string>();
let tickInProgress = false;
let botAccountsCache: BotAccount[] | null = null;
let stockTrackersInitialized = false;

interface BotSeed {
	username: string;
	name: string;
	prefix: string;
}
interface BotAccount extends BotSeed {
	id: number;
	nextCoinAt: Date;
	nextRugAt: Date;
	lastSocialAt: Date | null;
}

function randomBetween(min: number, max: number): number {
	return min + Math.random() * (max - min);
}

function randomDateInRange(minDelay: number, maxDelay: number): Date {
	return new Date(Date.now() + randomBetween(minDelay, maxDelay));
}

async function ensureBotAccounts(): Promise<BotAccount[]> {
	if (botAccountsCache) return botAccountsCache;

	const bots: BotAccount[] = [];

	for (const seed of BOT_SEEDS) {
		const [existingAccount] = await db
			.select({ id: user.id, isBot: user.isBot })
			.from(user)
			.where(eq(user.username, seed.username))
			.limit(1);
		let account: { id: number; isBot: boolean | null } | undefined = existingAccount;

		if (!account) {
			const [created] = await db
				.insert(user)
				.values({
					name: seed.name,
					username: seed.username,
					email: `${seed.username}@bots.rugplay.invalid`,
					bio: 'Automated Rugplay account. I trade the in-game markets and occasionally make questionable calls. No real money is involved.',
					baseCurrencyBalance: '3000.00000000',
					isBot: true
				})
				.onConflictDoNothing()
				.returning({ id: user.id });

			account = created ? { id: created.id, isBot: true } : undefined;
			if (!account) {
				[account] = await db
					.select({ id: user.id, isBot: user.isBot })
					.from(user)
					.where(eq(user.username, seed.username))
					.limit(1);
			}
		}

		if (!account || !account.isBot) {
			throw new Error(`Cannot provision bot account ${seed.username}: username is already in use`);
		}

		let [profile] = await db
			.select({
				nextCoinAt: botProfile.nextCoinAt,
				nextRugAt: botProfile.nextRugAt,
				lastSocialAt: botProfile.lastSocialAt
			})
			.from(botProfile)
			.where(eq(botProfile.userId, account.id))
			.limit(1);

		if (!profile) {
			const now = Date.now();
			[profile] = await db
				.insert(botProfile)
				.values({
					userId: account.id,
					nextActionAt: new Date(now + randomBetween(60_000, 15 * 60_000)),
					nextCoinAt: new Date(now + randomBetween(6 * 60 * 60_000, 7 * DAY)),
					nextRugAt: new Date(now + randomBetween(7 * DAY, 14 * DAY))
				})
				.returning({
					nextCoinAt: botProfile.nextCoinAt,
					nextRugAt: botProfile.nextRugAt,
					lastSocialAt: botProfile.lastSocialAt
				});
		}

		if (!profile) {
			throw new Error(`Failed to initialize bot profile for ${seed.username}`);
		}

		bots.push({
			...seed,
			id: account.id,
			nextCoinAt: profile.nextCoinAt,
			nextRugAt: profile.nextRugAt,
			lastSocialAt: profile.lastSocialAt
		});
	}

	botAccountsCache = bots;
	return botAccountsCache;
}

async function ensureStockTrackers(issuerId: number): Promise<void> {
	if (stockTrackersInitialized) return;

	for (const tracker of STOCK_SEEDS) {
		const [existingTracker] = await db
			.select({ ticker: stockTracker.ticker })
			.from(stockTracker)
			.where(eq(stockTracker.ticker, tracker.ticker))
			.limit(1);
		if (existingTracker) continue;

		const [existingCoin] = await db
			.select({ id: coin.id })
			.from(coin)
			.where(eq(coin.symbol, tracker.ticker))
			.limit(1);
		if (existingCoin) {
			if (!warnedStockConflicts.has(tracker.ticker)) {
				warnedStockConflicts.add(tracker.ticker);
				console.error(`Synthetic stock tracker ${tracker.ticker} was not created: symbol is already in use`);
			}
			continue;
		}

		const supply = 10;
		const initialPoolBase = supply * tracker.basePrice;
		const now = new Date();
		await db.transaction(async (tx) => {
			const [newCoin] = await tx
				.insert(coin)
				.values({
					name: tracker.name,
					symbol: tracker.ticker,
					creatorId: issuerId,
					initialSupply: supply.toFixed(8),
					circulatingSupply: supply.toFixed(8),
					currentPrice: tracker.basePrice.toFixed(8),
					marketCap: initialPoolBase.toFixed(2),
					poolCoinAmount: supply.toFixed(8),
					poolBaseCurrencyAmount: initialPoolBase.toFixed(8),
					isListed: true,
					isLocked: false,
					tradingUnlocksAt: null,
					createdAt: now,
					updatedAt: now
				})
				.returning({ id: coin.id });

			await tx.insert(stockTracker).values({
				ticker: tracker.ticker,
				coinId: newCoin.id,
				basePrice: tracker.basePrice.toFixed(8),
				referencePrice: tracker.basePrice.toFixed(8),
				lastUpdatedAt: now
			});
			await tx.insert(priceHistory).values({
				coinId: newCoin.id,
				price: tracker.basePrice.toFixed(8),
				timestamp: now
			});
		});
	}
	stockTrackersInitialized = true;
}

function getLocalOrigin(): string {
	const defaultPort = dev ? 5173 : 3000;
	const port = Number(process.env.PORT ?? defaultPort);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`Invalid PORT for the bot runtime: ${process.env.PORT}`);
	}
	return `http://127.0.0.1:${port}`;
}

async function withBotSession<T>(
	userId: number,
	action: (cookieHeader: string) => Promise<T>
): Promise<T> {
	const context = await auth.$context;
	const session = await context.internalAdapter.createSession(String(userId), false);
	const signedToken = `${session.token}.${await makeSignature(session.token, context.secret)}`;
	const cookieHeader = `${context.authCookies.sessionToken.name}=${signedToken}`;

	try {
		return await action(cookieHeader);
	} finally {
		try {
			await context.internalAdapter.deleteSession(session.token);
		} catch (cleanupError) {
			console.error(`Failed to remove temporary bot session for user ${userId}:`, cleanupError);
		}
	}
}

function getBotActionField(body: unknown, key: string): string | undefined {
	if (body instanceof FormData) {
		const value = body.get(key);
		return typeof value === 'string' ? value : undefined;
	}
	if (typeof body !== 'object' || body === null || !(key in body)) return undefined;
	const value = (body as Record<string, unknown>)[key];
	return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
		? String(value)
		: undefined;
}

function describeBotAction(
	path: string,
	method: string,
	body: unknown
): { action: string; summary: string } {
	const parts = path
		.split('?')[0]
		.split('/')
		.filter(Boolean)
		.map(decodeURIComponent);
	const amount = getBotActionField(body, 'amount') ?? getBotActionField(body, 'betAmount');
	const methodLabel = method.toLowerCase();

	if (parts[1] === 'coin' && parts[2] === 'create') {
		const symbol = getBotActionField(body, 'symbol');
		const name = getBotActionField(body, 'name');
		if (method === 'GET') {
			return { action: 'coin_creation_quote', summary: 'Checked coin creation cost' };
		}
		return {
			action: 'coin_create',
			summary: `Created ${symbol ?? 'a coin'}${name ? ` (${name})` : ''}`
		};
	}
	if (parts[1] === 'coin' && parts[3] === 'trade') {
		const type = getBotActionField(body, 'type')?.toUpperCase() ?? 'TRADE';
		const amountDescription =
			amount === undefined
				? ''
				: type === 'BUY'
					? ` for $${amount}`
					: ` (${amount} units)`;
		return {
			action: 'coin_trade',
			summary: `${type} ${parts[2]}${amountDescription}`
		};
	}
	if (parts[1] === 'coin' && parts[3] === 'comments') {
		const content = getBotActionField(body, 'content');
		return {
			action: 'coin_comment',
			summary: `Commented on ${parts[2]}${content ? `: ${content.slice(0, 240)}` : ''}`
		};
	}
	if (parts[1] === 'arcade') {
		const game = parts[2] ?? 'game';
		const detail = parts[3] ? ` (${parts[3]})` : '';
		const tile = getBotActionField(body, 'tileIndex');
		const summaryParts = [`Arcade ${game}${detail}`];
		if (amount) summaryParts.push(`wager $${amount}`);
		if (tile) summaryParts.push(`selected tile ${tile}`);
		return {
			action: `arcade_${game}`,
			summary: summaryParts.join(', ')
		};
	}
	if (parts[1] === 'user' && parts[3] === 'follow') {
		return {
			action: method === 'DELETE' ? 'unfollow_user' : 'follow_user',
			summary: `${method === 'DELETE' ? 'Unfollowed' : 'Followed'} @${parts[2]}`
		};
	}
	if (parts[1] === 'transfer') {
		const recipient = getBotActionField(body, 'recipientUsername') ?? 'another user';
		const coinSymbol = getBotActionField(body, 'coinSymbol');
		return {
			action: 'transfer',
			summary: `Transferred ${
				coinSymbol ? `${amount ?? ''} ${coinSymbol}` : `$${amount ?? ''}`
			} to @${recipient}`
		};
	}
	if (parts[1] === 'watchlist') {
		return {
			action: method === 'DELETE' ? 'watchlist_remove' : 'watchlist_add',
			summary: `${method === 'DELETE' ? 'Removed' : 'Added'} ${parts[2]} ${
				method === 'DELETE' ? 'from' : 'to'
			} watchlist`
		};
	}
	if (parts[1] === 'hopium' && parts[4] === 'bet') {
		const side = getBotActionField(body, 'side');
		return {
			action: 'hopium_bet',
			summary: `Bet ${side === 'true' ? 'YES' : 'NO'}${
				amount ? ` $${amount}` : ''
			} on question ${parts[3]}`
		};
	}
	if (parts[1] === 'season' && parts[2] === 'join') {
		return { action: 'season_join', summary: 'Joined the active season' };
	}
	if (parts[1] === 'shop') {
		const item = getBotActionField(body, 'tier') ?? getBotActionField(body, 'itemKey') ?? '';
		return {
			action: 'shop',
			summary: `${methodLabel === 'delete' ? 'Changed' : 'Used'} shop item${item ? `: ${item}` : ''}`
		};
	}
	if (parts[1] === 'rewards') return { action: 'reward_claim', summary: 'Claimed daily rewards' };
	if (parts[1] === 'achievements') return { action: 'achievement_claim', summary: 'Claimed achievements' };

	return { action: 'api_action', summary: `${method} ${path}` };
}

async function writeBotActivity(
	bot: BotAccount,
	activity: { action: string; summary: string },
	success: boolean,
	result?: string
): Promise<void> {
	try {
		await db.insert(botActivityLog).values({
			botUserId: bot.id,
			botUsername: bot.username,
			botName: bot.name,
			action: activity.action,
			summary: result ? `${activity.summary} — ${result}` : activity.summary,
			success
		});
	} catch (logError) {
		console.error(`Failed to write bot activity log for @${bot.username}:`, logError);
	}
}

async function botApi<T = Record<string, unknown>>(
	bot: BotAccount,
	cookieHeader: string,
	path: string,
	options: {
		method?: string;
		body?: unknown;
		activity?: { action: string; summary: string };
	} = {}
): Promise<T> {
	if (!path.startsWith('/api/') || path.startsWith('//')) {
		throw new Error(`Bot API path must be a local API route: ${path}`);
	}

	const origin = getLocalOrigin();
	const url = new URL(path, origin);
	if (url.origin !== origin) {
		throw new Error(`Bot API request cannot leave the local application: ${path}`);
	}

	const headers = new Headers({ cookie: cookieHeader, origin });
	let body: BodyInit | undefined;
	if (options.body instanceof FormData) {
		body = options.body;
	} else if (options.body !== undefined) {
		headers.set('content-type', 'application/json');
		body = JSON.stringify(options.body);
	}

	const method = options.method ?? 'GET';
	const activity = options.activity ?? describeBotAction(path, method, options.body);
	let response: Response;
	try {
		response = await fetch(url, {
			method,
			headers,
			body,
			signal: AbortSignal.timeout(30_000)
		});
	} catch (requestError) {
		await writeBotActivity(bot, activity, false, 'Request failed before receiving a response');
		throw requestError;
	}
	const responseText = await response.text();
	let result: unknown = null;
	if (responseText) {
		try {
			result = JSON.parse(responseText);
		} catch {
			if (response.ok) {
				await writeBotActivity(bot, activity, false, 'The API returned an invalid response');
				throw new Error(`Bot API ${method} ${path} returned a non-JSON response`);
			}
			result = responseText;
		}
	}

	if (!response.ok) {
		const errorMessage =
			typeof result === 'object' && result !== null && 'error' in result
				? String(result.error)
				: typeof result === 'object' && result !== null && 'message' in result
					? String(result.message)
					: String(result).slice(0, 200);
		await writeBotActivity(bot, activity, false, `Request failed with HTTP ${response.status}`);
		throw new Error(`Bot API ${method} ${path} failed (${response.status}): ${errorMessage}`);
	}

	await writeBotActivity(bot, activity, true);
	return result as T;
}

async function updateSyntheticTrackers(): Promise<void> {
	const trackers = await db.select({ ticker: stockTracker.ticker }).from(stockTracker);
	const now = Date.now();

	for (const { ticker } of trackers) {
		const update = await db.transaction(async (tx) => {
			const [tracker] = await tx
				.select({
					coinId: stockTracker.coinId,
					basePrice: stockTracker.basePrice,
					referencePrice: stockTracker.referencePrice,
					lastUpdatedAt: stockTracker.lastUpdatedAt
				})
				.from(stockTracker)
				.where(eq(stockTracker.ticker, ticker))
				.for('update')
				.limit(1);
			if (!tracker || now - tracker.lastUpdatedAt.getTime() < TRACKER_INTERVAL) return null;

			const [coinData] = await tx
				.select({
					circulatingSupply: coin.circulatingSupply,
					poolCoinAmount: coin.poolCoinAmount,
					poolBaseCurrencyAmount: coin.poolBaseCurrencyAmount
				})
				.from(coin)
				.where(eq(coin.id, tracker.coinId))
				.for('update')
				.limit(1);
			if (!coinData) return null;

			const basePrice = Number(tracker.basePrice);
			const referencePrice = Number(tracker.referencePrice);
			const poolCoinAmount = Number(coinData.poolCoinAmount);
			const poolBaseCurrencyAmount = Number(coinData.poolBaseCurrencyAmount);
			if (
				basePrice <= 0 ||
				referencePrice <= 0 ||
				poolCoinAmount <= 0 ||
				poolBaseCurrencyAmount <= 0
			) {
				throw new Error(`Synthetic tracker ${ticker} has an invalid price or liquidity pool`);
			}

			const meanReversion = ((basePrice - referencePrice) / basePrice) * 0.0005;
			const randomMove = (Math.random() - 0.5) * 0.004;
			const nextPrice = Math.max(
				basePrice * 0.5,
				Math.min(basePrice * 1.5, referencePrice * (1 + meanReversion + randomMove))
			);
			const constantProduct = poolCoinAmount * poolBaseCurrencyAmount;
			const nextPoolCoin = Math.sqrt(constantProduct / nextPrice);
			const nextPoolBase = Math.sqrt(constantProduct * nextPrice);
			const updatedAt = new Date(now);

			await tx.insert(priceHistory).values({
				coinId: tracker.coinId,
				price: nextPrice.toFixed(8),
				timestamp: updatedAt
			});
			const metrics = await calculate24hMetrics(tracker.coinId, nextPrice, tx);
			await tx
				.update(coin)
				.set({
					currentPrice: nextPrice.toFixed(8),
					marketCap: (Number(coinData.circulatingSupply) * nextPrice).toFixed(2),
					poolCoinAmount: nextPoolCoin.toFixed(8),
					poolBaseCurrencyAmount: nextPoolBase.toFixed(8),
					change24h: metrics.change24h.toFixed(4),
					volume24h: metrics.volume24h.toFixed(2),
					updatedAt
				})
				.where(eq(coin.id, tracker.coinId));
			await tx
				.update(stockTracker)
				.set({ referencePrice: nextPrice.toFixed(8), lastUpdatedAt: updatedAt })
				.where(eq(stockTracker.ticker, ticker));

			return {
				currentPrice: nextPrice,
				marketCap: Number(coinData.circulatingSupply) * nextPrice,
				change24h: metrics.change24h,
				volume24h: metrics.volume24h,
				poolCoinAmount: nextPoolCoin,
				poolBaseCurrencyAmount: nextPoolBase
			};
		});

		if (update) {
			redis.publish(`prices:${ticker}`, JSON.stringify(update)).catch((publishError) => {
				console.error(`Failed to publish synthetic price update for ${ticker}:`, publishError);
			});
		}
	}
}

async function getBotBalance(userId: number): Promise<number> {
	const [account] = await db
		.select({ balance: user.baseCurrencyBalance })
		.from(user)
		.where(eq(user.id, userId))
		.limit(1);
	if (!account) throw new Error(`Bot account ${userId} no longer exists`);
	return Number(account.balance);
}

async function createCoin(bot: BotAccount, cookieHeader: string): Promise<boolean> {
	if (bot.nextCoinAt.getTime() > Date.now()) return false;

	const costs = await botApi<{ totalCost: number }>(bot, cookieHeader, '/api/coin/create');
	const balance = await getBotBalance(bot.id);
	if (balance < costs.totalCost) {
		await db
			.update(botProfile)
			.set({ nextCoinAt: randomDateInRange(DAY, 2 * DAY) })
			.where(eq(botProfile.userId, bot.id));
		return false;
	}

	const suffix = randomInt(1000, 10000).toString();
	const formData = new FormData();
	formData.set('name', `${bot.prefix}Token${suffix}`);
	formData.set('symbol', `${bot.prefix}${suffix}`);
	const result = await botApi<{ coin: { symbol: string } }>(bot, cookieHeader, '/api/coin/create', {
		method: 'POST',
		body: formData
	});

	await db
		.update(botProfile)
		.set({ nextCoinAt: randomDateInRange(7 * DAY, 14 * DAY) })
		.where(eq(botProfile.userId, bot.id));

	const availableAfterCreation = balance - costs.totalCost;
	const investment = Math.min(1500, Math.floor(availableAfterCreation * 0.8));
	if (investment >= 1) {
		await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(result.coin.symbol)}/trade`, {
			method: 'POST',
			body: { type: 'BUY', amount: investment }
		});
	}
	return true;
}

async function attemptRugPull(bot: BotAccount, cookieHeader: string): Promise<boolean> {
	if (bot.nextRugAt.getTime() > Date.now()) return false;

	const holdings = await db
		.select({
			coinId: coin.id,
			symbol: coin.symbol,
			quantity: userPortfolio.quantity,
			poolCoinAmount: coin.poolCoinAmount
		})
		.from(userPortfolio)
		.innerJoin(coin, eq(coin.id, userPortfolio.coinId))
		.where(
			and(
				eq(userPortfolio.userId, bot.id),
				eq(coin.creatorId, bot.id),
				eq(coin.isListed, true),
				eq(coin.isLocked, false),
				gt(userPortfolio.quantity, '0'),
				sql`NOT EXISTS (
					SELECT 1 FROM ${stockTracker}
					WHERE ${stockTracker.coinId} = ${coin.id}
				)`
			)
		)
		.limit(20);

	for (const holding of holdings) {
		const [humanHolder] = await db
			.select({ id: userPortfolio.userId })
			.from(userPortfolio)
			.innerJoin(user, eq(user.id, userPortfolio.userId))
			.where(
				and(
					eq(userPortfolio.coinId, holding.coinId),
					eq(user.isBot, false),
					gt(userPortfolio.quantity, '0')
				)
			)
			.limit(1);
		if (!humanHolder) continue;

		const quantity = Number(holding.quantity);
		const poolAmount = Number(holding.poolCoinAmount);
		const sellAmount = Math.min(quantity * 0.99, poolAmount * 0.99);
		if (sellAmount <= 0.000001) continue;

		await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(holding.symbol)}/trade`, {
			method: 'POST',
			body: { type: 'SELL', amount: sellAmount },
			activity: {
				action: 'rug_pull',
				summary: `Rug-pulled ${holding.symbol} by selling ${sellAmount} units`
			}
		});
		await db
			.update(botProfile)
			.set({ nextRugAt: randomDateInRange(7 * DAY, 14 * DAY) })
			.where(eq(botProfile.userId, bot.id));
		return true;
	}

	await db
		.update(botProfile)
		.set({ nextRugAt: randomDateInRange(DAY, 2 * DAY) })
		.where(eq(botProfile.userId, bot.id));
	return false;
}

async function tradeCoin(bot: BotAccount, cookieHeader: string): Promise<void> {
	const holdings = await db
		.select({
			symbol: coin.symbol,
			quantity: userPortfolio.quantity,
			poolCoinAmount: coin.poolCoinAmount,
			change24h: coin.change24h,
			isListed: coin.isListed,
			isLocked: coin.isLocked
		})
		.from(userPortfolio)
		.innerJoin(coin, eq(coin.id, userPortfolio.coinId))
		.where(eq(userPortfolio.userId, bot.id))
		.limit(50);

	const sellable = holdings.filter(
		(holding) => holding.isListed && !holding.isLocked && Number(holding.quantity) > 0
	);
	if (sellable.length > 0 && Math.random() < 0.4) {
		const holding = sellable[randomInt(sellable.length)];
		const amount = Math.min(
			Number(holding.quantity) * randomBetween(0.1, 0.4),
			Number(holding.poolCoinAmount) * 0.9
		);
		if (amount > 0.000001) {
			await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(holding.symbol)}/trade`, {
				method: 'POST',
				body: { type: 'SELL', amount }
			});
			return;
		}
	}

	const balance = await getBotBalance(bot.id);
	if (balance < 1) return;

	const coins = await db
		.select({ symbol: coin.symbol, change24h: coin.change24h })
		.from(coin)
		.where(
			and(
				eq(coin.isListed, true),
				eq(coin.isLocked, false),
				gt(coin.poolCoinAmount, '0'),
				gt(coin.poolBaseCurrencyAmount, '0')
			)
		)
		.orderBy(desc(coin.createdAt))
		.limit(50);
	if (coins.length === 0) return;

	const discounted = coins.filter((candidate) => Number(candidate.change24h ?? 0) < -5);
	const coinToBuy = (discounted.length > 0 ? discounted : coins)[
		randomInt(discounted.length > 0 ? discounted.length : coins.length)
	];
	const amount = Math.min(randomBetween(10, 100), balance * 0.15);
	if (amount < 1) return;

	await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(coinToBuy.symbol)}/trade`, {
		method: 'POST',
		body: { type: 'BUY', amount }
	});
}

async function playArcade(bot: BotAccount, cookieHeader: string): Promise<void> {
	const balance = await getBotBalance(bot.id);
	if (balance < 1) return;
	const amount = Math.min(10, Math.max(1, balance * 0.01));
	const game = randomInt(5);

	if (game === 0) {
		await botApi(bot, cookieHeader, '/api/arcade/slots', { method: 'POST', body: { amount } });
		return;
	}
	if (game === 1) {
		await botApi(bot, cookieHeader, '/api/arcade/dice', {
			method: 'POST',
			body: { selectedNumber: randomInt(1, 7), amount }
		});
		return;
	}
	if (game === 2) {
		await botApi(bot, cookieHeader, '/api/arcade/coinflip', {
			method: 'POST',
			body: { side: Math.random() < 0.5 ? 'heads' : 'tails', amount }
		});
		return;
	}
	if (game === 3) {
		const started = await botApi<{ sessionToken: string }>(bot, cookieHeader, '/api/arcade/mines/start', {
			method: 'POST',
			body: { betAmount: amount, mineCount: randomInt(3, 7) }
		});
		const revealed = await botApi<{ hitMine: boolean }>(
			bot,
			cookieHeader,
			'/api/arcade/mines/reveal',
			{
				method: 'POST',
				body: { sessionToken: started.sessionToken, tileIndex: randomInt(0, 25) }
			}
		);
		if (!revealed.hitMine) {
			await botApi(bot, cookieHeader, '/api/arcade/mines/cashout', {
				method: 'POST',
				body: { sessionToken: started.sessionToken }
			});
		}
		return;
	}

	const started = await botApi<{ sessionToken: string }>(bot, cookieHeader, '/api/arcade/tower/start', {
		method: 'POST',
		body: { betAmount: amount, difficulty: 'easy' }
	});
	const stepped = await botApi<{ hitBomb: boolean; status?: string }>(
		bot,
		cookieHeader,
		'/api/arcade/tower/step',
		{
			method: 'POST',
			body: {
				sessionToken: started.sessionToken,
				tileIndex: randomInt(0, twr_difficulty_config.easy.tiles)
			}
		}
	);
	if (!stepped.hitBomb && stepped.status !== 'won') {
		await botApi(bot, cookieHeader, '/api/arcade/tower/cashout', {
			method: 'POST',
			body: { sessionToken: started.sessionToken }
		});
	}
}

function canPostSocial(lastSocialAt: Date | null): boolean {
	return !lastSocialAt || Date.now() - lastSocialAt.getTime() >= 18 * 60 * 60 * 1000;
}

async function commentOnCoin(bot: BotAccount, cookieHeader: string): Promise<void> {
	if (!canPostSocial(bot.lastSocialAt)) return;
	const coins = await db
		.select({ symbol: coin.symbol })
		.from(coin)
		.where(eq(coin.isListed, true))
		.orderBy(desc(coin.createdAt))
		.limit(50);
	if (coins.length === 0) return;

	const target = coins[randomInt(coins.length)];
	const content = COMMENT_TEMPLATES[randomInt(COMMENT_TEMPLATES.length)];
	await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(target.symbol)}/comments`, {
		method: 'POST',
		body: { content }
	});
	await db
		.update(botProfile)
		.set({ lastSocialAt: new Date() })
		.where(eq(botProfile.userId, bot.id));
}

async function followAnotherBot(bot: BotAccount, cookieHeader: string): Promise<void> {
	if (!canPostSocial(bot.lastSocialAt)) return;
	const followedRows = await db
		.select({ followingId: userFollow.followingId })
		.from(userFollow)
		.where(eq(userFollow.followerId, bot.id));
	const followedIds = new Set(followedRows.map((row) => row.followingId));

	const candidates = await db
		.select({ id: user.id, username: user.username })
		.from(botProfile)
		.innerJoin(user, eq(user.id, botProfile.userId))
		.where(sql`${user.id} <> ${bot.id}`)
		.limit(20);
	const target = candidates.find((candidate) => !followedIds.has(candidate.id));
	if (!target) return;

	await botApi(bot, cookieHeader, `/api/user/${encodeURIComponent(target.username)}/follow`, {
		method: 'POST'
	});
	await db
		.update(botProfile)
		.set({ lastSocialAt: new Date() })
		.where(eq(botProfile.userId, bot.id));
}

async function transferToAnotherBot(bot: BotAccount, cookieHeader: string): Promise<void> {
	const balance = await getBotBalance(bot.id);

	const activeParticipants = await db
		.select({ userId: seasonParticipant.userId })
		.from(seasonParticipant)
		.innerJoin(season, eq(season.id, seasonParticipant.seasonId))
		.where(eq(season.status, 'ACTIVE'));
	const competingIds = new Set(activeParticipants.map((participant) => participant.userId));
	const recipients = await db
		.select({ id: user.id, username: user.username })
		.from(botProfile)
		.innerJoin(user, eq(user.id, botProfile.userId))
		.where(sql`${user.id} <> ${bot.id}`)
		.limit(20);
	const recipient = recipients.find((candidate) => !competingIds.has(candidate.id));
	if (!recipient) return;

	const holdings = await db
		.select({
			symbol: coin.symbol,
			quantity: userPortfolio.quantity,
			currentPrice: coin.currentPrice
		})
		.from(userPortfolio)
		.innerJoin(coin, eq(coin.id, userPortfolio.coinId))
		.where(and(eq(userPortfolio.userId, bot.id), eq(coin.isListed, true)))
		.limit(50);
	const transferable = holdings.filter(
		(holding) => Number(holding.quantity) * Number(holding.currentPrice) >= 10
	);
	if (transferable.length > 0 && Math.random() < 0.5) {
		const holding = transferable[randomInt(transferable.length)];
		const price = Number(holding.currentPrice);
		const amount = Math.min(Number(holding.quantity) * 0.1, 100 / price);
		if (amount * price >= 10) {
			await botApi(bot, cookieHeader, '/api/transfer', {
				method: 'POST',
				body: {
					recipientUsername: recipient.username,
					type: 'COIN',
					amount,
					coinSymbol: holding.symbol
				}
			});
			return;
		}
	}

	const amount = Math.min(25, balance * 0.05);
	if (amount < 10) return;
	await botApi(bot, cookieHeader, '/api/transfer', {
		method: 'POST',
		body: { recipientUsername: recipient.username, type: 'CASH', amount }
	});
}

async function updateWatchlist(bot: BotAccount, cookieHeader: string): Promise<void> {
	const coins = await db
		.select({ id: coin.id, symbol: coin.symbol })
		.from(coin)
		.where(eq(coin.isListed, true))
		.orderBy(desc(coin.createdAt))
		.limit(50);
	if (coins.length === 0) return;

	const entries = await db
		.select({ coinId: userWatchlist.coinId, symbol: coin.symbol })
		.from(userWatchlist)
		.innerJoin(coin, eq(coin.id, userWatchlist.coinId))
		.where(eq(userWatchlist.userId, bot.id));
	if (entries.length >= MAX_WATCHLIST_COINS) {
		const watched = entries[randomInt(entries.length)];
		await botApi(bot, cookieHeader, `/api/watchlist/${encodeURIComponent(watched.symbol)}`, {
			method: 'DELETE'
		});
		return;
	}

	const target = coins[randomInt(coins.length)];
	const [entry] = await db
		.select({ coinId: userWatchlist.coinId })
		.from(userWatchlist)
		.where(and(eq(userWatchlist.userId, bot.id), eq(userWatchlist.coinId, target.id)))
		.limit(1);
	await botApi(bot, cookieHeader, `/api/watchlist/${encodeURIComponent(target.symbol)}`, {
		method: entry ? 'DELETE' : 'POST'
	});
}

async function placeHopiumBet(bot: BotAccount, cookieHeader: string): Promise<void> {
	const balance = await getBotBalance(bot.id);
	if (balance < 1) return;
	const questions = await db
		.select({
			id: predictionQuestion.id,
			totalYesAmount: predictionQuestion.totalYesAmount,
			totalNoAmount: predictionQuestion.totalNoAmount
		})
		.from(predictionQuestion)
		.where(
			and(
				eq(predictionQuestion.status, 'ACTIVE'),
				gt(predictionQuestion.resolutionDate, new Date())
			)
		)
		.limit(50);
	if (questions.length === 0) return;

	const question = questions[randomInt(questions.length)];
	const side = Number(question.totalYesAmount) <= Number(question.totalNoAmount);
	const amount = Math.min(25, balance * 0.02);
	if (amount < 0.01) return;
	await botApi(bot, cookieHeader, `/api/hopium/questions/${question.id}/bet`, {
		method: 'POST',
		body: { side, amount: Math.round(amount * 100) / 100 }
	});
}

async function enterSeason(bot: BotAccount, cookieHeader: string): Promise<void> {
	const activeSeason = await getActiveSeason();
	if (!activeSeason) return;
	const [entry] = await db
		.select({ id: seasonParticipant.id })
		.from(seasonParticipant)
		.where(
			and(
				eq(seasonParticipant.seasonId, activeSeason.id),
				eq(seasonParticipant.userId, bot.id)
			)
		)
		.limit(1);
	if (entry || (await getBotBalance(bot.id)) < Number(activeSeason.rankedStake)) return;
	await botApi(bot, cookieHeader, '/api/season/join', { method: 'POST' });
}

async function useShop(bot: BotAccount, cookieHeader: string): Promise<void> {
	const [account] = await db
		.select({ gems: user.gems, nameColor: user.nameColor })
		.from(user)
		.where(eq(user.id, bot.id))
		.limit(1);
	if (!account) throw new Error(`Bot account ${bot.id} no longer exists`);

	if (account.gems >= CRATE_TIERS.standard.cost) {
		await botApi(bot, cookieHeader, '/api/shop/crate', {
			method: 'POST',
			body: { tier: 'standard' }
		});
		return;
	}

	const inventory = await db
		.select({ itemKey: userInventory.itemKey })
		.from(userInventory)
		.where(and(eq(userInventory.userId, bot.id), eq(userInventory.itemType, 'namecolor')))
		.limit(20);
	const color = inventory.find((item) => item.itemKey !== account.nameColor);
	if (color) {
		await botApi(bot, cookieHeader, '/api/shop/equip', {
			method: 'POST',
			body: { itemType: 'namecolor', itemKey: color.itemKey }
		});
	}
}

async function claimAchievements(bot: BotAccount, cookieHeader: string): Promise<void> {
	const [unclaimed] = await db
		.select({ id: userAchievement.id })
		.from(userAchievement)
		.where(and(eq(userAchievement.userId, bot.id), eq(userAchievement.claimed, false)))
		.limit(1);
	if (!unclaimed) return;
	await botApi(bot, cookieHeader, '/api/achievements/claim', {
		method: 'POST',
		body: { claimAll: true }
	});
}

async function performNormalAction(bot: BotAccount, cookieHeader: string): Promise<void> {
	const [account] = await db
		.select({ lastRewardClaim: user.lastRewardClaim })
		.from(user)
		.where(eq(user.id, bot.id))
		.limit(1);
	if (!account) throw new Error(`Bot account ${bot.id} no longer exists`);

	if (!account.lastRewardClaim || Date.now() - account.lastRewardClaim.getTime() >= TWELVE_HOURS) {
		await botApi(bot, cookieHeader, '/api/rewards/claim', { method: 'POST' });
		return;
	}

	if (Math.random() < 0.05) {
		await claimAchievements(bot, cookieHeader);
		return;
	}

	const action = randomInt(10);
	if (action <= 3) {
		await tradeCoin(bot, cookieHeader);
	} else if (action === 4) {
		await playArcade(bot, cookieHeader);
	} else if (action === 5) {
		await commentOnCoin(bot, cookieHeader);
	} else if (action === 6) {
		await followAnotherBot(bot, cookieHeader);
	} else if (action === 7) {
		await transferToAnotherBot(bot, cookieHeader);
	} else if (action === 8) {
		await updateWatchlist(bot, cookieHeader);
	} else {
		const sideAction = randomInt(4);
		if (sideAction === 0) await placeHopiumBet(bot, cookieHeader);
		else if (sideAction === 1) await enterSeason(bot, cookieHeader);
		else if (sideAction === 2) await useShop(bot, cookieHeader);
		else await claimAchievements(bot, cookieHeader);
	}
}

export async function runBotTick(): Promise<void> {
	if (tickInProgress) return;
	tickInProgress = true;

	try {
		const bots = await ensureBotAccounts();
		if (bots.length === 0) return;
		await ensureStockTrackers(bots[0].id);
		await updateSyntheticTrackers();

		const [dueBot] = await db
			.select({
				id: user.id,
				username: user.username,
				nextCoinAt: botProfile.nextCoinAt,
				nextRugAt: botProfile.nextRugAt,
				lastSocialAt: botProfile.lastSocialAt
			})
			.from(botProfile)
			.innerJoin(user, eq(user.id, botProfile.userId))
			.where(and(eq(user.isBanned, false), lte(botProfile.nextActionAt, new Date())))
			.orderBy(asc(botProfile.nextActionAt))
			.limit(1);
		if (!dueBot) return;

		const seed = BOT_SEEDS.find((candidate) => candidate.username === dueBot.username);
		if (!seed) throw new Error(`No bot configuration exists for ${dueBot.username}`);
		const bot: BotAccount = { ...seed, ...dueBot };

		await db
			.update(botProfile)
			.set({ nextActionAt: randomDateInRange(30 * 60_000, 90 * 60_000) })
			.where(eq(botProfile.userId, bot.id));

		try {
			await withBotSession(bot.id, async (cookieHeader) => {
				if (await attemptRugPull(bot, cookieHeader)) return;
				if (await createCoin(bot, cookieHeader)) return;
				await performNormalAction(bot, cookieHeader);
			});
			await writeBotActivity(
				bot,
				{ action: 'scheduled_turn', summary: 'Completed a scheduled bot activity cycle' },
				true
			);
			await db
				.update(botProfile)
				.set({ actionCount: sql`${botProfile.actionCount} + 1` })
				.where(eq(botProfile.userId, bot.id));
		} catch (actionError) {
			await writeBotActivity(
				bot,
				{ action: 'scheduled_turn', summary: 'Scheduled bot activity cycle failed' },
				false,
				actionError instanceof Error ? actionError.message.slice(0, 200) : 'Unknown error'
			);
			await db
				.update(botProfile)
				.set({
					nextActionAt: randomDateInRange(10 * 60_000, 20 * 60_000),
					nextCoinAt:
						bot.nextCoinAt.getTime() <= Date.now()
							? randomDateInRange(DAY, 2 * DAY)
							: bot.nextCoinAt,
					nextRugAt:
						bot.nextRugAt.getTime() <= Date.now()
							? randomDateInRange(DAY, 2 * DAY)
							: bot.nextRugAt
				})
				.where(eq(botProfile.userId, bot.id));
			throw actionError;
		}
	} finally {
		tickInProgress = false;
	}
}
