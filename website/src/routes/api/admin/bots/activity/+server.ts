import { auth } from '$lib/auth';
import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { botActivityLog, user } from '$lib/server/db/schema';
import { desc, eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, url }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) throw error(401, 'Not authenticated');

	const [currentUser] = await db
		.select({ isAdmin: user.isAdmin })
		.from(user)
		.where(eq(user.id, Number(session.user.id)))
		.limit(1);
	if (!currentUser?.isAdmin) throw error(403, 'Admin access required');

	const limit = Number(url.searchParams.get('limit') ?? 100);
	if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
		throw error(400, 'Limit must be an integer between 1 and 200');
	}
	const offset = Number(url.searchParams.get('offset') ?? 0);
	if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
		throw error(400, 'Offset must be an integer between 0 and 1,000,000');
	}

	try {
		const rows = await db
			.select({
				id: botActivityLog.id,
				botUsername: botActivityLog.botUsername,
				botName: botActivityLog.botName,
				action: botActivityLog.action,
				summary: botActivityLog.summary,
				success: botActivityLog.success,
				createdAt: botActivityLog.createdAt
			})
			.from(botActivityLog)
			.orderBy(desc(botActivityLog.createdAt), desc(botActivityLog.id))
			.limit(limit + 1)
			.offset(offset);
		const hasMore = rows.length > limit;

		return json(
			{ activities: rows.slice(0, limit), hasMore, offset },
			{ headers: { 'Cache-Control': 'no-store, private' } }
		);
	} catch (queryError) {
		console.error('Failed to fetch bot activity logs:', queryError);
		throw error(500, 'Failed to fetch bot activity logs');
	}
};
