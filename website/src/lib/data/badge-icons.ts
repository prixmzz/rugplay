import { BadgeCheck, BookOpen, Bot, Box, Compass, Crown, Flame, Gamepad2, Gem, Heart, Landmark, Medal, Rocket, ShieldCheck, Sparkles, Star, Target, TrendingUp, Trophy, Wallet, Zap } from 'lucide-svelte';

export const BADGE_ICONS = {
	star: Star, trophy: Trophy, compass: Compass, rocket: Rocket, trend: TrendingUp,
	medal: Medal, sparkles: Sparkles, target: Target, shield: ShieldCheck, flame: Flame,
	landmark: Landmark, gamepad: Gamepad2, gem: Gem, crown: Crown, book: BookOpen,
	heart: Heart, bot: Bot, check: BadgeCheck, wallet: Wallet, zap: Zap, box: Box
};

export function getBadgeIcon(key: string) {
	if (!key.startsWith('lucide:')) return undefined;
	const name = key.slice(7);
	return Object.hasOwn(BADGE_ICONS, name) ? BADGE_ICONS[name as keyof typeof BADGE_ICONS] : undefined;
}
