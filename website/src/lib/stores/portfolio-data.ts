import { get, writable } from 'svelte/store';
import { USER_DATA } from './user-data';

export interface PortfolioSummary {
    baseCurrencyBalance: number;
    baseCurrencyBalanceExact?: string;
    totalCoinValue: number;
    totalValue: number;
    currency: string;
}

export interface PortfolioData extends PortfolioSummary {
    coinHoldings: Array<{
        symbol: string;
        quantity: number;
        quantityExact?: string;
        currentPrice: number;
        value: number;
        percentageChange: number;
        costBasis?: number;
        change24h: number;
        icon?: string;
        portfolioPercent: number;
    }>;
}

export const PORTFOLIO_SUMMARY = writable<PortfolioSummary | null>(null);

export const PORTFOLIO_DATA = writable<PortfolioData | null>(null);
let summaryVersion = 0;
let dataVersion = 0;

export async function fetchPortfolioSummary() {
    const userId = get(USER_DATA)?.id;
    if (!userId) return null;
    const version = ++summaryVersion;
    try {
        const response = await fetch('/api/portfolio/summary', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (response.ok) {
            const data = await response.json();
            if (get(USER_DATA)?.id !== userId) return null;
            if (version === summaryVersion) PORTFOLIO_SUMMARY.set(data);
            return data;
        }
    } catch (error) {
        console.error('Failed to fetch portfolio summary:', error);
    }
    return null;
}

export async function fetchPortfolioData() {
    const userId = get(USER_DATA)?.id;
    if (!userId) return null;
    const summary = ++summaryVersion;
    const version = ++dataVersion;
    try {
        const response = await fetch('/api/portfolio/total', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (response.ok) {
            const data = await response.json();
            if (get(USER_DATA)?.id !== userId) return null;
            if (version === dataVersion) PORTFOLIO_DATA.set(data);
            if (summary === summaryVersion) PORTFOLIO_SUMMARY.set({
                baseCurrencyBalance: data.baseCurrencyBalance,
                baseCurrencyBalanceExact: data.baseCurrencyBalanceExact,
                totalCoinValue: data.totalCoinValue,
                totalValue: data.totalValue,
                currency: data.currency
            });
            return data;
        }
    } catch (error) {
        console.error('Failed to fetch portfolio data:', error);
    }
    return null;
}
