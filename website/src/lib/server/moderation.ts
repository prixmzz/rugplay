import { env } from '$env/dynamic/private';

let warnedMissingModerationUrl = false;

export async function isNameAppropriate(name: string): Promise<boolean> {
	const endpoint = env.MODERATION_SERVICE_URL?.trim();
	if (!endpoint) {
		if (!warnedMissingModerationUrl) {
			console.warn('Name moderation is disabled because MODERATION_SERVICE_URL is not configured');
			warnedMissingModerationUrl = true;
		}
		return true;
	}

	try {
		const url = new URL(endpoint);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') {
			throw new Error('MODERATION_SERVICE_URL must use HTTP or HTTPS');
		}

		const response = await fetch(url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({ name }),
			signal: AbortSignal.timeout(5_000)
		});

		if (!response.ok) {
			console.error('Moderation service error:', response.status, response.statusText);
			return true;
		}

		const result = await response.json();
		return result.appropriate !== false;
	} catch (error) {
		console.error('Failed to check name with moderation service; allowing name:', error);
		return true;
	}
}
