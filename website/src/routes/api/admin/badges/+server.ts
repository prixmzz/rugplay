import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { customBadge } from '$lib/server/db/schema';
import { requireAdmin } from '$lib/server/admin';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request }) => {
	await requireAdmin(request);
	return json({ badges: await db.select().from(customBadge).orderBy(customBadge.name) });
};

export const POST: RequestHandler = async ({ request }) => {
	await requireAdmin(request);
	const body = await request.json().catch(() => null);
	if (typeof body?.name !== 'string' || typeof body.color !== 'string') throw error(400, 'A badge name and color are required');
	const name = body.name.trim();
	const description = typeof body.description === 'string' ? body.description.trim() : '';
	const icon = typeof body.icon === 'string' ? body.icon.trim() || '★' : '★';
	const color = body.color.toLowerCase();
	if (name.length < 2 || name.length > 40 || description.length > 160 || icon.length > 16 || !/^#[a-f0-9]{6}$/.test(color)) {
		throw error(400, 'Enter a name of 2–40 characters, a short icon, and a valid hex color');
	}
	const [badge] = await db.insert(customBadge).values({ name, description, icon, color })
		.onConflictDoNothing({ target: customBadge.name }).returning();
	if (!badge) throw error(409, 'That badge name is already in use');
	return json({ badge }, { status: 201 });
};
