import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { customBadge } from '$lib/server/db/schema';
import { requireAdmin } from '$lib/server/admin';
import { deleteObject, uploadBadgeImage } from '$lib/server/s3';
import { MAX_BADGE_ART_SIZE } from '$lib/data/constants';
import { getBadgeIcon } from '$lib/data/badge-icons';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request }) => {
	await requireAdmin(request);
	return json({ badges: await db.select().from(customBadge).orderBy(customBadge.name) });
};

export const POST: RequestHandler = async ({ request }) => {
	await requireAdmin(request);
	const multipart = request.headers.get('content-type')?.includes('multipart/form-data');
	const form = multipart ? await request.formData().catch(() => null) : null;
	const body = multipart
		? { name: form?.get('name'), description: form?.get('description'), icon: form?.get('icon'), color: form?.get('color') }
		: await request.json().catch(() => null);
	if (typeof body?.name !== 'string' || typeof body.color !== 'string') throw error(400, 'A badge name and color are required');
	const name = body.name.trim();
	const description = typeof body.description === 'string' ? body.description.trim() : '';
	const icon = typeof body.icon === 'string' ? body.icon.trim() || 'lucide:star' : 'lucide:star';
	const color = body.color.toLowerCase();
	if (name.length < 2 || name.length > 40 || description.length > 160 || icon.length > 16 || !/^#[a-f0-9]{6}$/.test(color)) {
		throw error(400, 'Enter a name of 2–40 characters, a short icon, and a valid color');
	}
	if (icon.startsWith('lucide:') && !getBadgeIcon(icon)) throw error(400, 'Choose a valid badge icon');

	const file = form?.get('image');
	let image: string | null = null;
	if (file instanceof File && file.size > 0) {
		if (file.size > MAX_BADGE_ART_SIZE) throw error(400, 'Badge art must be at most 500 KB');
		try {
			image = await uploadBadgeImage(new Uint8Array(await file.arrayBuffer()), file.type);
		} catch (failure) {
			console.error('Badge image upload failed:', failure);
			throw error(400, 'Could not upload badge art. Choose a JPEG, PNG, GIF, or WebP image.');
		}
	}

	try {
		const [badge] = await db.insert(customBadge).values({ name, description, icon, color, image })
			.onConflictDoNothing({ target: customBadge.name }).returning();
		if (!badge) throw error(409, 'That badge name is already in use');
		return json({ badge }, { status: 201 });
	} catch (failure) {
		if (image) await deleteObject(image).catch(console.error);
		throw failure;
	}
};
