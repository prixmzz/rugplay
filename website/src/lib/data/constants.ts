// FILE UPLOAD
export const MAX_FILE_SIZE = 1 * 1024 * 1024; // 1MB
// Leave room for multipart fields within adapter-node's default 512 KiB limit.
export const MAX_BADGE_ART_SIZE = 500 * 1024;

// COIN CREATION COSTS
export const CREATION_FEE = 100; // $100 creation fee
export const FIXED_SUPPLY = 1000000000; // 1 billion tokens
export const STARTING_PRICE = 0.000001; // $0.000001 per token
export const INITIAL_LIQUIDITY = FIXED_SUPPLY * STARTING_PRICE; // $1000
export const TOTAL_COST = CREATION_FEE + INITIAL_LIQUIDITY; // $1100
export const BOT_INITIAL_LIQUIDITY = 100;

export function getCreationFee(_coinsCreated: number): number {
	return CREATION_FEE;
}

export function getCreationTotalCost(coinsCreated: number): number {
	return getCreationFee(coinsCreated) + INITIAL_LIQUIDITY;
}

// TRADING FEES
// removes currency from circulation on every trade for a tiny whiny fee
export const SWAP_FEE_BPS = 30;
export const SWAP_FEE_RATE = SWAP_FEE_BPS / 10_000; // 0.3%
export const SIDEBAR_TRADE_MIN_VALUE = 1000;

// TRANSFER FEES
// Burned on cash transfers between users
export const CASH_TRANSFER_FEE_RATE = 0.01; // 1%

// WATCHLIST
export const MAX_WATCHLIST_COINS = 50;

// FOLLOWING
export const MAX_FOLLOWING = 200;
// The home page feed uses the same minimum as player trades in the sidebar.
export const FOLLOWING_FEED_MIN_VALUE = SIDEBAR_TRADE_MIN_VALUE;
export const FOLLOWING_FEED_DAYS = 7;
// Most recent followers / followed players listed on a profile.
export const FOLLOW_LIST_LIMIT = 200;

// PROMO CODES
export const MAX_PROMO_REWARD = 1_000_000;
