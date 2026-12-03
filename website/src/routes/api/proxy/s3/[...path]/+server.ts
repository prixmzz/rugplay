import { error, isHttpError } from '@sveltejs/kit';
import { generateDownloadUrl } from '$lib/server/s3';

export async function GET({ params, request }) {
	const path = params.path;

	if (!path) {
		throw error(400, 'Path is required');
	}

	if (
		path.includes('..') ||
		path.includes('\0') ||
		(!path.startsWith('avatars/') && !path.startsWith('coins/') && !/^badges\/badge-[a-f0-9-]+\.webp$/.test(path))
	) {
		throw error(400, 'Invalid path');
	}

	try {
		const downloadUrl = await generateDownloadUrl(path);
		const response = await fetch(downloadUrl, { signal: request.signal });

		if (!response.ok) {
			throw error(response.status, 'Failed to fetch from S3');
		}

		const contentType = response.headers.get('content-type') || 'application/octet-stream';

		let cacheControl: string;

		if (path.startsWith('coins/') || path.startsWith('badges/')) {
			cacheControl = 'public, max-age=31536000, immutable';
		} else if (path.startsWith('avatars/')) {
			cacheControl = 'public, max-age=60';
		} else {
			cacheControl = 'public, max-age=86400';
		}

		return new Response(response.body, {
			headers: {
				'Content-Type': contentType,
				'Cache-Control': cacheControl,
				'Access-Control-Allow-Origin': '*',
				'Access-Control-Allow-Methods': 'GET',
				'Access-Control-Allow-Headers': 'Content-Type'
			}
		});
	} catch (e) {
		if (isHttpError(e)) throw e;
		console.error('Proxy error:', e);
		throw error(500, 'Failed to proxy S3 request');
	}
}
