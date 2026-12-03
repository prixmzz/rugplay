export type Rarity = 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface NameColorItem {
	key: string;
	label: string;
	rarity: Rarity;
	price: number; // gems
	classes: string;
	style?: string;
}

export const RARITY_LABEL: Record<Rarity, string> = {
	uncommon: 'Uncommon',
	rare: 'Rare',
	epic: 'Epic',
	legendary: 'Legendary',
};

export const RARITY_CLASS: Record<Rarity, string> = {
	uncommon: 'text-emerald-500',
	rare: 'text-blue-500',
	epic: 'text-purple-500',
	legendary: 'text-yellow-400',
};

export const NAME_COLOR_CATALOG: NameColorItem[] = [
	// Uncommon
	{ key: 'green', label: 'Green Candle', rarity: 'uncommon', price: 300, classes: 'text-green-500' },
	{ key: 'blue', label: 'Blue Chip', rarity: 'uncommon', price: 300, classes: 'text-blue-500' },
	{ key: 'orange', label: 'Orange Peel', rarity: 'uncommon', price: 400, classes: 'text-orange-400' },
	// Rare
	{ key: 'purple', label: 'Purple Haze', rarity: 'rare', price: 700, classes: 'text-purple-500' },
	{ key: 'red', label: 'Red Alert', rarity: 'rare', price: 700, classes: 'text-red-500' },
	// Epic
	{ key: 'gold', label: 'Gold Rush', rarity: 'epic', price: 1400, classes: 'text-yellow-400' },
	{ key: 'aurora', label: 'Aurora', rarity: 'epic', price: 1700, classes: 'bg-clip-text text-transparent', style: 'background-image: linear-gradient(90deg, #10b981, #22d3ee, #a78bfa)' },
	{ key: 'sunset', label: 'Sunset Tape', rarity: 'rare', price: 750, classes: 'bg-clip-text text-transparent', style: 'background-image: linear-gradient(90deg, #fb7185, #f59e0b)' },
	{
		key: 'fire',
		label: 'Degen Fire',
		rarity: 'epic',
		price: 1800,
		classes: 'bg-clip-text text-transparent',
		style: 'background-image: linear-gradient(90deg, #f97316, #ef4444, #f59e0b)',
	},
	{
		key: 'ocean',
		label: 'Ocean Wave',
		rarity: 'epic',
		price: 1600,
		classes: 'bg-clip-text text-transparent',
		style: 'background-image: linear-gradient(90deg, #06b6d4, #3b82f6, #8b5cf6)',
	},
	// Legendary
	{
		key: 'rainbow',
		label: 'Rainbow Baby',
		rarity: 'legendary',
		price: 4500,
		classes: 'bg-clip-text text-transparent animate-rainbow-text',
		style: 'background-image: linear-gradient(90deg, #ef4444, #f97316, #eab308, #22c55e, #3b82f6, #8b5cf6, #ec4899)',
	},
	{
		key: 'diamond',
		label: 'Diamond Hands',
		rarity: 'legendary',
		price: 5000,
		classes: 'bg-clip-text text-transparent animate-diamond-shimmer',
		style: 'background-image: linear-gradient(135deg, #e2e8f0, #67e8f9, #c084fc, #e2e8f0)',
	},
];

export type CosmeticType = 'profiletitle' | 'avatarframe';
export type ShopItemType = 'namecolor' | CosmeticType;
export type CosmeticItem = Omit<NameColorItem, 'price'> & { type: CosmeticType };

export const COSMETIC_CATALOG: CosmeticItem[] = [
	{ type: 'profiletitle', key: 'dip-scout', label: 'Dip Scout', rarity: 'uncommon', classes: 'text-emerald-500' },
	{ type: 'profiletitle', key: 'market-maker', label: 'Market Maker', rarity: 'rare', classes: 'text-blue-500' },
	{ type: 'profiletitle', key: 'pool-keeper', label: 'Pool Keeper', rarity: 'epic', classes: 'text-purple-500' },
	{ type: 'profiletitle', key: 'market-legend', label: 'Market Legend', rarity: 'legendary', classes: 'text-yellow-400' },
	{ type: 'profiletitle', key: 'vault-operator', label: 'Vault Operator', rarity: 'uncommon', classes: 'text-teal-500' },
	{ type: 'profiletitle', key: 'after-hours', label: 'After Hours', rarity: 'rare', classes: 'text-indigo-400' },
	{ type: 'profiletitle', key: 'ticker-tactician', label: 'Ticker Tactician', rarity: 'epic', classes: 'text-fuchsia-500' },
	{ type: 'profiletitle', key: 'midnight-mogul', label: 'Midnight Mogul', rarity: 'legendary', classes: 'bg-clip-text text-transparent', style: 'background-image: linear-gradient(90deg, #38bdf8, #a78bfa, #f472b6)' },
	{ type: 'avatarframe', key: 'mint-ring', label: 'Mint Ring', rarity: 'uncommon', classes: 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-background' },
	{ type: 'avatarframe', key: 'tidal-ring', label: 'Tidal Ring', rarity: 'rare', classes: 'ring-2 ring-cyan-400 ring-offset-2 ring-offset-background' },
	{ type: 'avatarframe', key: 'nova-ring', label: 'Nova Ring', rarity: 'epic', classes: 'ring-2 ring-violet-500 ring-offset-2 ring-offset-background' },
	{ type: 'avatarframe', key: 'crown-ring', label: 'Crown Ring', rarity: 'legendary', classes: 'ring-2 ring-yellow-400 ring-offset-2 ring-offset-background' },
	{ type: 'avatarframe', key: 'copper-halo', label: 'Copper Halo', rarity: 'uncommon', classes: 'ring-2 ring-orange-400 ring-offset-2 ring-offset-background' },
	{ type: 'avatarframe', key: 'eclipse-halo', label: 'Eclipse Halo', rarity: 'epic', classes: 'ring-2 ring-fuchsia-400 ring-offset-2 ring-offset-indigo-950 shadow-[0_0_12px_#c026d3]' },
	{ type: 'avatarframe', key: 'aurora-halo', label: 'Aurora Halo', rarity: 'legendary', classes: 'ring-2 ring-teal-300 ring-offset-2 ring-offset-indigo-900 shadow-[0_0_16px_#38bdf8]' }
];

export const SHOP_ITEM_LABEL: Record<ShopItemType, string> = {
	namecolor: 'name color', profiletitle: 'profile title', avatarframe: 'avatar frame'
};

export function getCosmetic(type: CosmeticType, key?: string | null) {
	return COSMETIC_CATALOG.find((item) => item.type === type && item.key === key);
}

export function getRewardItems(type: Exclude<CrateRewardTier['type'], 'cash'>) {
	return type === 'color' ? NAME_COLOR_CATALOG : COSMETIC_CATALOG.filter((item) => item.type === type);
}

export type CrateTierId = 'standard' | 'premium' | 'legendary' | 'mythic' | 'titles' | 'frames' | 'aurora';
export const MAX_CRATE_BATCH = 10;

export interface CrateReward {
	type: 'cash' | 'color' | 'cosmetic';
	cashAmount: number;
	itemType?: ShopItemType;
	itemKey?: string | null;
	itemLabel?: string | null;
	colorKey?: string | null;
	colorLabel?: string | null;
	colorRarity?: Rarity | null;
	alreadyOwned?: boolean;
}

export interface CrateTier {
	id: CrateTierId;
	label: string;
	description: string;
	cost: number;
	accent: string;
	sprite: { idle: string; open: string };
	rewards: CrateRewardTier[];
}

export interface CrateRewardTier {
	weight: number;
	type: 'cash' | 'color' | CosmeticType;
	min: number;
	max: number;
	rarity: Rarity | null;
	label: string;
}

export const CRATE_TIERS: Record<CrateTierId, CrateTier> = {
	standard: {
		id: 'standard',
		label: 'Starter Crate',
		description: 'Common rewards with a chance at uncommon colors.',
		cost: 150,
		accent: '#a0724a',
		sprite: { idle: '/chests/chest1_idle.png', open: '/chests/chest1_open.png' },
		rewards: [
			{ weight: 40, type: 'cash', min: 250,  max: 2000,  rarity: null,       label: '$250–2,000' },
			{ weight: 25, type: 'cash', min: 2000,  max: 5000,  rarity: null,       label: '$2,000–5,000' },
			{ weight: 25, type: 'color', min: 100,  max: 100,   rarity: 'uncommon', label: 'Uncommon color + $100' },
			{ weight: 10, type: 'color', min: 250,  max: 250,   rarity: 'rare',     label: 'Rare color + $250' },
		],
	},
	premium: {
		id: 'premium',
		label: 'Trader Crate',
		description: 'Better odds for rare and epic colors.',
		cost: 400,
		accent: '#5b8dd9',
		sprite: { idle: '/chests/chest2_idle.png', open: '/chests/chest2_open.png' },
		rewards: [
			{ weight: 25, type: 'cash',  min: 1000,  max: 5000,  rarity: null,       label: '$1,000–5,000' },
			{ weight: 15, type: 'cash',  min: 5000,  max: 15000, rarity: null,       label: '$5,000–15,000' },
			{ weight: 30, type: 'color', min: 500,   max: 500,   rarity: 'rare',     label: 'Rare color + $500' },
			{ weight: 22, type: 'color', min: 1500,  max: 1500,  rarity: 'epic',     label: 'Epic color + $1,500' },
			{ weight: 8,  type: 'color', min: 5000,  max: 5000,  rarity: 'legendary', label: 'Legendary color + $5,000' },
		],
	},
	legendary: {
		id: 'legendary',
		label: 'Momentum Crate',
		description: 'High chance of rare+ colors. Best legendary odds.',
		cost: 1000,
		accent: '#e5a63b',
		sprite: { idle: '/chests/chest3_idle.png', open: '/chests/chest3_open.png' },
		rewards: [
			{ weight: 15, type: 'cash',  min: 5000,  max: 25000, rarity: null,       label: '$5,000–25,000' },
			{ weight: 30, type: 'color', min: 1000,  max: 1000,  rarity: 'rare',     label: 'Rare color + $1,000' },
			{ weight: 30, type: 'color', min: 2500,  max: 2500,  rarity: 'epic',     label: 'Epic color + $2,500' },
			{ weight: 25, type: 'color', min: 10000, max: 10000, rarity: 'legendary', label: 'Legendary color + $10,000' },
		],
	},
	mythic: {
		id: 'mythic',
		label: 'Mythic Crate',
		description: 'The ultimate crate. Very high chance of epic+ color.',
		cost: 2500,
		accent: '#c24adb',
		sprite: { idle: '/chests/chest4_idle.png', open: '/chests/chest4_open.png' },
		rewards: [
			{ weight: 10, type: 'cash',  min: 15000, max: 75000, rarity: null,       label: '$15,000–75,000' },
			{ weight: 35, type: 'color', min: 5000,  max: 5000,  rarity: 'epic',     label: 'Epic color + $5,000' },
			{ weight: 55, type: 'color', min: 20000, max: 20000, rarity: 'legendary', label: 'Legendary color + $20,000' },
		],
	},
	titles: {
		id: 'titles', label: 'Title Crate', description: 'Unlock new titles that appear on your profile.', cost: 300,
		accent: '#0d9488', sprite: { idle: '/chests/chest2_idle.png', open: '/chests/chest2_open.png' },
		rewards: [
			{ weight: 15, type: 'cash', min: 1000, max: 2500, rarity: null, label: '$1,000–2,500' },
			{ weight: 45, type: 'profiletitle', min: 100, max: 100, rarity: 'uncommon', label: 'Uncommon title + $100' },
			{ weight: 25, type: 'profiletitle', min: 250, max: 250, rarity: 'rare', label: 'Rare title + $250' },
			{ weight: 10, type: 'profiletitle', min: 500, max: 500, rarity: 'epic', label: 'Epic title + $500' },
			{ weight: 5, type: 'profiletitle', min: 1000, max: 1000, rarity: 'legendary', label: 'Legendary title + $1,000' }
		]
	},
	frames: {
		id: 'frames', label: 'Frame Crate', description: 'Unlock rings and frames for your avatar.', cost: 500,
		accent: '#8b5cf6', sprite: { idle: '/chests/chest3_idle.png', open: '/chests/chest3_open.png' },
		rewards: [
			{ weight: 10, type: 'cash', min: 2500, max: 4500, rarity: null, label: '$2,500–4,500' },
			{ weight: 30, type: 'avatarframe', min: 200, max: 200, rarity: 'uncommon', label: 'Uncommon frame + $200' },
			{ weight: 30, type: 'avatarframe', min: 350, max: 350, rarity: 'rare', label: 'Rare frame + $350' },
			{ weight: 20, type: 'avatarframe', min: 750, max: 750, rarity: 'epic', label: 'Epic frame + $750' },
			{ weight: 10, type: 'avatarframe', min: 1500, max: 1500, rarity: 'legendary', label: 'Legendary frame + $1,500' }
		]
	},
	aurora: {
		id: 'aurora', label: 'Aurora Crate', description: 'A collection of bright titles, frames, and colors.', cost: 1200,
		accent: '#0ea5e9', sprite: { idle: '/chests/chest4_idle.png', open: '/chests/chest4_open.png' },
		rewards: [
			{ weight: 30, type: 'color', min: 1500, max: 1500, rarity: 'epic', label: 'Epic name color + $1,500' },
			{ weight: 30, type: 'avatarframe', min: 2000, max: 2000, rarity: 'epic', label: 'Epic avatar frame + $2,000' },
			{ weight: 25, type: 'profiletitle', min: 2500, max: 2500, rarity: 'legendary', label: 'Legendary profile title + $2,500' },
			{ weight: 15, type: 'avatarframe', min: 3000, max: 3000, rarity: 'legendary', label: 'Legendary avatar frame + $3,000' }
		]
	}
};

export const CRATE_COST = CRATE_TIERS.standard.cost;

export function getColorByKey(key: string): NameColorItem | undefined {
	return NAME_COLOR_CATALOG.find((c) => c.key === key);
}
