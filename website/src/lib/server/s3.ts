import {
	S3Client,
	GetObjectCommand,
	PutObjectCommand,
	DeleteObjectCommand
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env as privateEnv } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { building } from '$app/environment';
import { processImage } from './image.js';
import { randomUUID } from 'node:crypto';

const s3Endpoint =
	publicEnv.PUBLIC_S3_ENDPOINT?.trim() ||
	publicEnv.PUBLIC_B2_ENDPOINT?.trim() ||
	'https://s3.us-west-002.backblazeb2.com';

if (!building && !publicEnv.PUBLIC_S3_ENDPOINT?.trim() && !publicEnv.PUBLIC_B2_ENDPOINT?.trim()) {
	throw new Error('PUBLIC_S3_ENDPOINT (or the legacy PUBLIC_B2_ENDPOINT) is not set');
}

const normalizedS3Endpoint = s3Endpoint.replace(/\/+$/, '');
const isCloudflareR2 = new URL(normalizedS3Endpoint).hostname.endsWith('.r2.cloudflarestorage.com');
const s3Region = isCloudflareR2
	? 'auto'
	: publicEnv.PUBLIC_S3_REGION?.trim() || publicEnv.PUBLIC_B2_REGION?.trim() || 'us-west-002';

const s3Client = new S3Client({
	endpoint: normalizedS3Endpoint,
	region: s3Region,
	credentials: async () => {
		const accessKeyId = privateEnv.S3_ACCESS_KEY_ID || privateEnv.PRIVATE_B2_KEY_ID;
		const secretAccessKey = privateEnv.S3_SECRET_ACCESS_KEY || privateEnv.PRIVATE_B2_APP_KEY;
		if (!accessKeyId || !secretAccessKey) {
			throw new Error(
				'S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY (or their legacy B2 equivalents) are required'
			);
		}
		return {
			accessKeyId,
			secretAccessKey
		};
	},
	forcePathStyle: true,
	requestChecksumCalculation: 'WHEN_REQUIRED',
	responseChecksumValidation: 'WHEN_REQUIRED'
});

function getBucket(): string {
	const bucket = publicEnv.PUBLIC_S3_BUCKET?.trim() || publicEnv.PUBLIC_B2_BUCKET?.trim();
	if (!bucket) throw new Error('PUBLIC_S3_BUCKET (or the legacy PUBLIC_B2_BUCKET) is not set');
	return bucket;
}

export async function generatePresignedUrl(key: string, contentType: string): Promise<string> {
	const command = new PutObjectCommand({
		Bucket: getBucket(),
		Key: key,
		ContentType: contentType
	});

	return getSignedUrl(s3Client, command, { expiresIn: 3600 }); // 1 hour
}

export async function deleteObject(key: string): Promise<void> {
	const command = new DeleteObjectCommand({
		Bucket: getBucket(),
		Key: key
	});

	await s3Client.send(command);
}

export async function generateDownloadUrl(key: string): Promise<string> {
	const command = new GetObjectCommand({
		Bucket: getBucket(),
		Key: key
	});

	return getSignedUrl(s3Client, command, { expiresIn: 3600 });
}

export async function uploadProfilePicture(
	identifier: string, // Can be user ID or a unique ID from social provider
	body: Uint8Array,
	contentType: string
): Promise<string> {
	if (!contentType || !contentType.startsWith('image/')) {
		throw new Error('Invalid file type. Only images are allowed.');
	}

	const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
	if (!allowedTypes.includes(contentType.toLowerCase())) {
		throw new Error('Unsupported image format. Only JPEG, PNG, GIF, and WebP are allowed.');
	}

	const processedImage = await processImage(Buffer.from(body));

	const key = `avatars/${identifier}.webp`;

	const command = new PutObjectCommand({
		Bucket: getBucket(),
		Key: key,
		Body: processedImage.buffer,
		ContentType: processedImage.contentType,
		ContentLength: processedImage.size
	});

	await s3Client.send(command);
	return key;
}

export async function uploadCoinIcon(
	coinSymbol: string,
	body: Uint8Array,
	contentType: string
): Promise<string> {
	return uploadUniqueIcon(`coins/${coinSymbol.toLowerCase()}`, body, contentType);
}

export async function uploadBadgeImage(body: Uint8Array, contentType: string): Promise<string> {
	return uploadUniqueIcon('badges/badge', body, contentType);
}

async function uploadUniqueIcon(prefix: string, body: Uint8Array, contentType: string): Promise<string> {
	if (!contentType || !contentType.startsWith('image/')) {
		throw new Error('Invalid file type. Only images are allowed.');
	}

	const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
	if (!allowedTypes.includes(contentType.toLowerCase())) {
		throw new Error('Unsupported image format. Only JPEG, PNG, GIF, and WebP are allowed.');
	}

	const processedImage = await processImage(Buffer.from(body));

	const key = `${prefix}-${randomUUID()}.webp`;

	const command = new PutObjectCommand({
		Bucket: getBucket(),
		Key: key,
		Body: processedImage.buffer,
		ContentType: processedImage.contentType,
		ContentLength: processedImage.size
	});

	await s3Client.send(command);
	return key;
}

export { s3Client };
