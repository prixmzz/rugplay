import { SWAP_FEE_BPS } from '../data/constants';

const DECIMAL_PLACES = 8;
const SCALE = 10n ** BigInt(DECIMAL_PLACES);
// The wallet, token quantities, reserves and prices are stored as numeric(30, 8).
export const MAX_TRADE_UNITS = 10n ** 30n - 1n;
const FEE_DENOMINATOR = 10_000n;
const FEE_BPS = BigInt(SWAP_FEE_BPS);

export type TradeSide = 'BUY' | 'SELL';
export interface SwapPool {
	coins: bigint;
	cash: bigint;
}

/** Parse a nonnegative decimal into the database's smallest units, rounding down. */
export function parseTradeAmount(value: string | number): bigint | null {
	const match = /^(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(value).trim());
	if (!match || !(match[1] || match[2])) return null;

	const [, whole, fraction = '', exponent = '0'] = match;
	const digits = (whole + fraction).replace(/^0+/, '');
	if (!digits) return 0n;

	const length = digits.length + DECIMAL_PLACES + Number(exponent) - fraction.length;
	if (length > 30) return null;
	if (length <= 0) return 0n;
	return BigInt(digits.slice(0, length).padEnd(length, '0'));
}

/** Format a nonnegative amount without losing significant digits. */
export function formatTradeAmount(units: bigint): string {
	const whole = units / SCALE;
	const fraction = (units % SCALE).toString().padStart(DECIMAL_PLACES, '0').replace(/0+$/, '');
	return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function tradeAmountNumber(units: bigint): number {
	return Number(formatTradeAmount(units));
}

function roundedPrice(cash: bigint, coins: bigint): bigint {
	return (cash * SCALE + coins / 2n) / coins;
}

function swapFee(gross: bigint): bigint {
	return gross * FEE_BPS / FEE_DENOMINATOR;
}

export function quoteSwap(side: TradeSide, amount: bigint, pool: SwapPool) {
	if (amount <= 0n || amount > MAX_TRADE_UNITS || pool.cash <= 0n || pool.coins <= 0n) return null;

	// Round outputs down so both reserves stay positive and the product of the
	// reserves cannot shrink through rounding. Sells add to the token reserve.
	const cashIn = side === 'BUY' ? amount - swapFee(amount) : 0n;
	const coinAmount = side === 'BUY' ? pool.coins * cashIn / (pool.cash + cashIn) : amount;
	if (coinAmount === 0n) return null;

	const gross = side === 'BUY' ? amount : pool.cash * coinAmount / (pool.coins + coinAmount);
	const fee = side === 'BUY' ? amount - cashIn : swapFee(gross);
	const cashAmount = side === 'BUY' ? gross : gross - fee;
	if (cashAmount === 0n) return null;

	const nextPool = side === 'BUY'
		? { coins: pool.coins - coinAmount, cash: pool.cash + cashIn }
		: { coins: pool.coins + coinAmount, cash: pool.cash - gross };
	if (nextPool.coins > MAX_TRADE_UNITS || nextPool.cash > MAX_TRADE_UNITS) return null;

	const storedPrice = roundedPrice(nextPool.cash, nextPool.coins);
	const executionPrice = roundedPrice(cashAmount, coinAmount);
	if (storedPrice > MAX_TRADE_UNITS || executionPrice > MAX_TRADE_UNITS) return null;

	// Compare the reserve ratios directly. The rounded display price can be zero
	// on older or very cheap coins, and subtracting two floats loses small moves.
	const before = pool.cash * nextPool.coins;
	const after = nextPool.cash * pool.coins;
	return {
		coinAmount,
		cashAmount,
		fee,
		nextPool,
		storedPrice,
		executionPrice,
		oldPrice: Number(pool.cash) / Number(pool.coins),
		newPrice: Number(nextPool.cash) / Number(nextPool.coins),
		priceImpact: (Number(after - before) / Number(before)) * 100
	};
}

/** Smallest token amount whose sell proceeds cover the requested net cash. */
export function coinsForSellProceeds(target: bigint, pool: SwapPool): bigint | null {
	if (target <= 0n || pool.coins <= 0n || pool.cash <= 0n) return null;

	// net = gross - floor(gross * feeRate), so invert the rounded fee first.
	const gross = (target - 1n) * FEE_DENOMINATOR / (FEE_DENOMINATOR - FEE_BPS) + 1n;
	const remaining = pool.cash - gross;
	if (remaining <= 0n) return null;
	return (pool.coins * gross + remaining - 1n) / remaining;
}
