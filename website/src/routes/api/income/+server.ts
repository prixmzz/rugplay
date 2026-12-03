import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { auth } from '$lib/auth';
import { db } from '$lib/server/db';
import { user, userPassiveIncome } from '$lib/server/db/schema';
import { MAX_TRADE_UNITS, formatTradeAmount, parseTradeAmount } from '$lib/utils/swap';
import type { RequestHandler } from './$types';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SAVINGS_LIMIT = parseTradeAmount(100_000)!;
const HOURLY_ALLOWANCE = parseTradeAmount(25)!;
type IncomeAccount = typeof userPassiveIncome.$inferSelect;

function earnings(account: IncomeAccount | undefined, createdAt: Date, now: number) {
	const savings = parseTradeAmount(account?.savingsBalance ?? '0') ?? 0n;
	const savingsTime = Math.max(0, Math.min(now - (account?.savingsUpdatedAt.getTime() ?? now), 7 * DAY));
	const interest = (parseTradeAmount(account?.savingsInterest ?? '0') ?? 0n) + savings * BigInt(savingsTime) / BigInt(DAY * 1000);
	const allowanceAt = account?.allowanceClaimedAt ?? createdAt;
	const elapsed = Math.max(0, now - allowanceAt.getTime());
	const allowance = BigInt(Math.min(24, Math.floor(elapsed / HOUR))) * HOURLY_ALLOWANCE;
	return { savings, interest, allowance, allowanceAt, elapsed };
}

function summary(balance: string, accrued: ReturnType<typeof earnings>) {
	return {
		balance,
		savings: formatTradeAmount(accrued.savings),
		interest: formatTradeAmount(accrued.interest),
		allowance: formatTradeAmount(accrued.allowance)
	};
}

async function authenticatedUser(request: Request) {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) throw error(401, 'Sign in to use passive income');
	return Number(session.user.id);
}

export const GET: RequestHandler = async ({ request }) => {
	const id = await authenticatedUser(request);
	const [row] = await db.select({ balance: user.baseCurrencyBalance, createdAt: user.createdAt, isBot: user.isBot, income: userPassiveIncome })
		.from(user).leftJoin(userPassiveIncome, eq(user.id, userPassiveIncome.userId)).where(eq(user.id, id));
	if (!row || row.isBot) throw error(403, 'Passive income is available to players');
	return json(summary(row.balance, earnings(row.income ?? undefined, row.createdAt, Date.now())));
};

export const POST: RequestHandler = async ({ request }) => {
	const id = await authenticatedUser(request);
	const body = await request.json().catch(() => null);
	const action = body?.action;
	if (action !== 'deposit' && action !== 'withdraw' && action !== 'collect') throw error(400, 'Invalid income action');
	const amount = typeof body.amount === 'string' || typeof body.amount === 'number' ? parseTradeAmount(body.amount) ?? 0n : 0n;
	if (action !== 'collect' && amount <= 0n) throw error(400, 'Enter a positive amount');

	const result = await db.transaction(async (tx) => {
		const [row] = await tx.select({ balance: user.baseCurrencyBalance, createdAt: user.createdAt, isBot: user.isBot })
			.from(user).where(eq(user.id, id)).for('update');
		if (!row || row.isBot) throw error(403, 'Passive income is available to players');
		const [account] = await tx.select().from(userPassiveIncome).where(eq(userPassiveIncome.userId, id));
		const now = Date.now();
		const accrued = earnings(account, row.createdAt, now);
		let balance = parseTradeAmount(row.balance);
		if (balance === null) throw error(400, 'Wallet balance is unavailable');

		let received = 0n;
		if (action === 'deposit') {
			if (amount > balance) throw error(400, 'Insufficient wallet balance');
			if (accrued.savings + amount > SAVINGS_LIMIT) throw error(400, 'Savings are capped at $100,000');
			balance -= amount;
			accrued.savings += amount;
		} else if (action === 'withdraw') {
			if (amount > accrued.savings) throw error(400, 'Insufficient savings');
			balance += amount;
			accrued.savings -= amount;
			received = amount;
		} else {
			received = accrued.interest + accrued.allowance;
			if (received === 0n) throw error(400, 'Nothing to collect yet');
			balance += received;
			if (accrued.allowance > 0n) accrued.allowanceAt = new Date(now - accrued.elapsed % HOUR);
			accrued.interest = 0n;
			accrued.allowance = 0n;
		}
		if (balance > MAX_TRADE_UNITS) throw error(400, 'This would exceed the wallet limit');

		const values = {
			savingsBalance: formatTradeAmount(accrued.savings), savingsInterest: formatTradeAmount(accrued.interest),
			savingsUpdatedAt: new Date(now), allowanceClaimedAt: accrued.allowanceAt
		};
		await tx.insert(userPassiveIncome).values({ userId: id, ...values })
			.onConflictDoUpdate({ target: userPassiveIncome.userId, set: values });
		const newBalance = formatTradeAmount(balance);
		await tx.update(user).set({ baseCurrencyBalance: newBalance, updatedAt: new Date(now) }).where(eq(user.id, id));
		return { ...summary(newBalance, accrued), received: formatTradeAmount(received) };
	});
	return json(result);
};
