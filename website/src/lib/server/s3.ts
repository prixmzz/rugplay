import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env as privateEnv } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { building } from '$app/environment';
import { processImage } from './image.js';
import { randomUUID } from 'node:crypto';

if (!building && !publicEnv.PUBLIC_B2_ENDPOINT) throw new Error('PUBLIC_B2_ENDPOINT is not set');
if (!building && !publicEnv.PUBLIC_B2_REGION) throw new Error('PUBLIC_B2_REGION is not set');

const s3Client = new S3Client({
    endpoint: publicEnv.PUBLIC_B2_ENDPOINT ?? 'https://s3.us-west-002.backblazeb2.com',
    region: publicEnv.PUBLIC_B2_REGION ?? 'us-west-002',
    credentials: async () => {
        if (!privateEnv.PRIVATE_B2_KEY_ID || !privateEnv.PRIVATE_B2_APP_KEY) {
            throw new Error('PRIVATE_B2_KEY_ID and PRIVATE_B2_APP_KEY are required for object storage');
        }
        return {
            accessKeyId: privateEnv.PRIVATE_B2_KEY_ID,
            secretAccessKey: privateEnv.PRIVATE_B2_APP_KEY,
        };
    },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
});

function getBucket(): string {
    if (!publicEnv.PUBLIC_B2_BUCKET) throw new Error('PUBLIC_B2_BUCKET is not set');
    return publicEnv.PUBLIC_B2_BUCKET;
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
    contentType: string,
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
        ContentLength: processedImage.size,
    });

    await s3Client.send(command);
    return key;
}

export async function uploadCoinIcon(
    coinSymbol: string,
    body: Uint8Array,
    contentType: string,
): Promise<string> {
    if (!contentType || !contentType.startsWith('image/')) {
        throw new Error('Invalid file type. Only images are allowed.');
    }

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
    if (!allowedTypes.includes(contentType.toLowerCase())) {
        throw new Error('Unsupported image format. Only JPEG, PNG, GIF, and WebP are allowed.');
    }

    const processedImage = await processImage(Buffer.from(body));

    const key = `coins/${coinSymbol.toLowerCase()}-${randomUUID()}.webp`;

    const command = new PutObjectCommand({
        Bucket: getBucket(),
        Key: key,
        Body: processedImage.buffer,
        ContentType: processedImage.contentType,
        ContentLength: processedImage.size,
    });

    await s3Client.send(command);
    return key;
}

export { s3Client };
