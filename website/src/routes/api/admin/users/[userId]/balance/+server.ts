import { error, json } from '@sveltejs/kit';
import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { user } from '$lib/server/db/schema';
import { requireAdmin } from '$lib/server/admin';
import type { RequestHandler } from './$types';

const AMOUNT_PATTERN = /^\d{1,22}(?:\.\d{1,8})?$/;

export const POST: RequestHandler = async ({ params, request }) => {
	await requireAdmin(request);

	if (!/^\d+$/.test(params.userId)) throw error(400, 'Invalid user ID');
	const userId = Number(params.userId);
	if (!Number.isSafeInteger(userId) || userId <= 0) throw error(400, 'Invalid user ID');

	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') throw error(400, 'Invalid request');

	const action = body.action;
	const amount = body.amount;
	if (action !== 'add' && action !== 'remove') {
		throw error(400, 'Action must be add or remove');
	}
	if (
		typeof amount !== 'string' ||
		!AMOUNT_PATTERN.test(amount) ||
		!Number.isFinite(Number(amount)) ||
		Number(amount) <= 0
	) {
		throw error(400, 'Amount must be positive and have at most 8 decimal places');
	}

	const balance = await db.transaction(async (tx) => {
		const [targetUser] = await tx
			.select({ id: user.id })
			.from(user)
			.where(eq(user.id, userId))
			.for('update')
			.limit(1);

		if (!targetUser) throw error(404, 'User not found');

		const where =
			action === 'remove'
				? and(eq(user.id, userId), gte(user.baseCurrencyBalance, amount))
				: and(
						eq(user.id, userId),
						sql`${user.baseCurrencyBalance} + CAST(${amount} AS NUMERIC) < 1e22::NUMERIC`
					);
		const balanceExpression =
			action === 'add'
				? sql`${user.baseCurrencyBalance} + CAST(${amount} AS NUMERIC)`
				: sql`${user.baseCurrencyBalance} - CAST(${amount} AS NUMERIC)`;

		const [updatedUser] = await tx
			.update(user)
			.set({ baseCurrencyBalance: balanceExpression, updatedAt: new Date() })
			.where(where)
			.returning({ balance: user.baseCurrencyBalance });

		if (!updatedUser) {
			throw error(
				400,
				action === 'remove' ? 'Insufficient balance' : 'Balance exceeds the supported maximum'
			);
		}
		return updatedUser.balance;
	});

	return json({ success: true, balance });
};
