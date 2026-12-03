import { parseTradeAmount, quoteSwap, tradeAmountNumber, type SwapPool } from '$lib/utils/swap';

export interface MarketSignal {
	id: number;
	symbol: string;
	creatorId: number | null;
	pool: SwapPool;
	trend: number;
	playerPressure: number;
	botPressure: number;
	playerCount: number;
	volume: number;
}

export interface BotPosition {
	market: MarketSignal;
	quantity: bigint;
	entryPrice: number;
}

export interface BotTrade {
	side: 'BUY' | 'SELL';
	symbol: string;
	amount: bigint;
	allIn?: boolean;
}

const STYLES = [
	{ name: 'Momentum trader', trend: 1.4, players: 1.2, bots: 0.30, reserve: 1000, size: 1700, depth: 1150, concentration: 4200, profit: 0.21, stop: 0.16, gamble: 0.008 },
	{ name: 'Dip buyer', trend: -0.85, players: 0.85, bots: 0.12, reserve: 1800, size: 1200, depth: 850, concentration: 3200, profit: 0.26, stop: 0.24, gamble: 0.004 },
	{ name: 'Crowd watcher', trend: 0.65, players: 2.2, bots: 0.13, reserve: 1100, size: 2100, depth: 1500, concentration: 4800, profit: 0.31, stop: 0.19, gamble: 0.016 },
	{ name: 'Scalper', trend: 0.85, players: 0.75, bots: 0.55, reserve: 2000, size: 800, depth: 500, concentration: 2600, profit: 0.09, stop: 0.08, gamble: 0.003 },
	{ name: 'Contrarian', trend: -0.55, players: 0.44, bots: -0.60, reserve: 1450, size: 1600, depth: 1050, concentration: 4100, profit: 0.26, stop: 0.28, gamble: 0.008 },
	{ name: 'High roller', trend: 1.05, players: 1.05, bots: 0.80, reserve: 250, size: 3900, depth: 2300, concentration: 7200, profit: 0.48, stop: 0.35, gamble: 0.055 }
] as const;

export const MIN_BOT_TRADE = parseTradeAmount('0.50')!;

export function botHash(text: string) {
	let hash = 2166136261;
	for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
	return hash >>> 0;
}

export function botStyle(username: string) {
	return STYLES[botHash(username) % STYLES.length];
}

function clamp(value: number, min: number, max: number) {
	return Math.max(min, Math.min(max, value));
}

function fraction(value: bigint, basisPoints: number) {
	return value * BigInt(Math.floor(basisPoints)) / 10_000n;
}

function minimum(first: bigint, ...amounts: bigint[]) {
	return amounts.reduce((smallest, amount) => amount < smallest ? amount : smallest, first);
}

export function orderPressure(buys: number, sells: number, traders: number, depth: number) {
	const volume = buys + sells;
	if (volume <= 0) return 0;
	const participation = Math.min(1, 0.2 + traders * 0.15);
	const strength = Math.min(1, Math.log10(1 + volume) / 4 + Math.min(0.5, volume / Math.max(depth, 1)));
	return (buys - sells) / volume * participation * strength;
}

export function chooseBotTrade(
	username: string,
	accountId: number,
	cash: bigint,
	positions: BotPosition[],
	markets: MarketSignal[],
	random = Math.random
): BotTrade | null {
	const style = botStyle(username);
	const sizeVariation = 0.45 + random() * 1.15;
	const riskVariation = 0.8 + (botHash(`${username}:risk`) % 51) / 100;
	const valueByCoin = new Map<number, bigint>();
	let equity = cash;
	for (const position of positions) {
		const value = quoteSwap('SELL', position.quantity, position.market.pool)?.cashAmount ?? 0n;
		equity += value;
		valueByCoin.set(position.market.id, value);
	}
	const reserve = fraction(equity, style.reserve);
	const maxPosition = fraction(equity, style.concentration);
	const needsCash = cash < reserve || cash < MIN_BOT_TRADE;

	const sales = positions.flatMap(({ market, quantity, entryPrice }) => {
		const heldValue = valueByCoin.get(market.id) ?? 0n;
		const amount = minimum(quantity, fraction(quantity, needsCash ? 9500 : 2500 + random() * 6000),
			fraction(market.pool.coins, style.depth * riskVariation * (needsCash ? 2 : 1.1)));
		const quote = quoteSwap('SELL', amount, market.pool);
		if (!quote || quote.cashAmount < MIN_BOT_TRADE) return [];

		const exitPrice = Number(quote.cashAmount) / Number(amount);
		const gain = entryPrice > 0 ? exitPrice / entryPrice - 1 : market.trend;
		const reversal = market.playerPressure * 0.65 + market.botPressure * 0.22 + market.trend * 0.3;
		const takeProfit = style.profit * riskVariation * (reversal > 0.35 ? 1.8 : 1);
		const stop = style.stop * riskVariation;
		const tooConcentrated = heldValue > maxPosition && heldValue > cash;
		if (!needsCash && !tooConcentrated && gain < takeProfit && gain > -stop && reversal > -0.30) return [];

		const cashNeed = needsCash ? 2 + Math.log10(1 + tradeAmountNumber(quote.cashAmount)) * 0.15 : 0;
		const score = cashNeed + (tooConcentrated ? 0.65 : 0) + Math.min(2, Math.abs(gain)) - reversal * 0.6 + random() * 0.20;
		return [{ symbol: market.symbol, amount, score }];
	}).sort((a, b) => b.score - a.score);
	const sale = sales[0];

	const candidates = markets.filter(market => market.creatorId !== accountId && market.pool.coins > 0n && market.pool.cash > 0n);
	if (cash >= MIN_BOT_TRADE && random() < style.gamble) {
		// High-risk turns can use the entire wallet. Look for a fill with real exit liquidity.
		const punts = candidates.filter(market => cash <= market.pool.cash * 2n && quoteSwap('BUY', cash, market.pool));
		if (punts.length) {
			const crowd = [...punts].sort((a, b) => b.playerPressure - a.playerPressure).slice(0, 8);
			const pool = random() < 0.55 ? crowd : punts;
			return { side: 'BUY', symbol: pool[Math.floor(random() * pool.length)].symbol, amount: cash, allIn: true };
		}
	}
	if (needsCash && sale) return { side: 'SELL', symbol: sale.symbol, amount: sale.amount };

	const budget = minimum(cash - reserve, fraction(cash, style.size * sizeVariation));
	const buys = budget < MIN_BOT_TRADE ? [] : candidates.flatMap(market => {
		const exposure = valueByCoin.get(market.id) ?? 0n;
		const depth = fraction(market.pool.cash, style.depth * sizeVariation * riskVariation);
		const amount = minimum(budget, depth, maxPosition - exposure);
		if (amount < MIN_BOT_TRADE || !quoteSwap('BUY', amount, market.pool)) return [];

		const affinity = (botHash(`${username}:${market.symbol}`) % 100) / 100;
		const holdingPenalty = maxPosition > 0n ? Number(exposure) / Number(maxPosition) * 0.6 : 0;
		const trend = clamp(market.trend, -1.2, 1.2);
		const score = trend * style.trend + market.playerPressure * style.players + market.botPressure * style.bots
			+ Math.min(0.30, Math.log10(1 + market.volume) / 14) + affinity * 0.4 + random() * 0.60 - holdingPenalty;
		return [{ symbol: market.symbol, amount, score }];
	}).sort((a, b) => b.score - a.score);
	const options = buys.slice(0, 7).filter(buy => buy.score >= buys[0].score - 0.55);
	const buy = options[Math.floor(random() ** 2 * options.length)];
	if (sale && (!buy || sale.score > buy.score || random() < 0.22)) {
		return { side: 'SELL', symbol: sale.symbol, amount: sale.amount };
	}
	return buy && buy.score > -0.15 ? { side: 'BUY', symbol: buy.symbol, amount: buy.amount } : null;
}
