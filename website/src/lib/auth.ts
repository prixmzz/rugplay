// src/lib/auth.ts (or your auth config file)
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { env as privateEnv } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { building, dev } from '$app/environment';
import { db } from "./server/db";
import * as schema from "./server/db/schema";
import { generateUsername } from "./utils/random";
import { apiKey } from "@better-auth/api-key";
import { sveltekitCookies } from "better-auth/svelte-kit";
import { getRequestEvent } from "$app/server";

if (!building && !privateEnv.DISCORD_CLIENT_ID) throw new Error('DISCORD_CLIENT_ID is not set');
if (!building && !privateEnv.DISCORD_CLIENT_SECRET) throw new Error('DISCORD_CLIENT_SECRET is not set');
if (!building && !privateEnv.PRIVATE_BETTER_AUTH_SECRET) throw new Error('PRIVATE_BETTER_AUTH_SECRET is not set');
if (!building && !publicEnv.PUBLIC_BETTER_AUTH_URL) throw new Error('PUBLIC_BETTER_AUTH_URL is not set');

export const auth = betterAuth({
    baseURL: publicEnv.PUBLIC_BETTER_AUTH_URL ?? 'http://localhost:5173',
    secret: privateEnv.PRIVATE_BETTER_AUTH_SECRET ?? 'build-only-secret',
    appName: "Rugplay",

    trustedOrigins: [
        publicEnv.PUBLIC_BETTER_AUTH_URL ?? 'http://localhost:5173',
        ...(dev ? ["http://localhost:5173"] : []),
    ],

    plugins: [
        apiKey({
            schema: {
                apikey: {
                    fields: { referenceId: 'userId' }
                }
            },
            defaultPrefix: 'rgpl_',
            rateLimit: {
                enabled: true,
                timeWindow: 1000 * 60 * 60 * 24, // 1 day
                maxRequests: 2000 // 2000 requests per day
            },
            permissions: {
                defaultPermissions: {
                    api: ['read']
                }
            }
        }),
        sveltekitCookies(getRequestEvent),
    ],
    database: drizzleAdapter(db, {
        provider: "pg",
        schema: schema,
    }),
    socialProviders: {
        discord: {
            clientId: privateEnv.DISCORD_CLIENT_ID ?? 'build-only-client-id',
            clientSecret: privateEnv.DISCORD_CLIENT_SECRET ?? 'build-only-client-secret',
        }
    },
    user: {
        additionalFields: {
            username: { type: "string", required: true, input: false, defaultValue: () => generateUsername() },
            isAdmin: { type: "boolean", required: true, input: false, defaultValue: false },
            isBanned: { type: "boolean", required: false, input: false },
            isBot: { type: "boolean", required: true, input: false, defaultValue: false },
            banReason: { type: "string", required: false, input: false },
            baseCurrencyBalance: { type: "string", required: false, input: false },
            bio: { type: "string", required: false, input: false },
            volumeMaster: { type: "string", required: false, input: false },
            volumeMuted: { type: "boolean", required: false, input: false },
        }
    },
    session: {
        expiresIn: 60 * 60 * 24 * 365,
        updateAge: 60 * 60 * 24,
        cookieCache: {
            enabled: true,
            maxAge: 60 * 5,
        }
    },
    advanced: {
        database: {
            generateId: "serial",
        }
    }
});