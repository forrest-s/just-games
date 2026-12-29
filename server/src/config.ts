// The API's settings, from environment variables. See .env.example.
import { z } from 'zod';

const settings = z.object({
    DATABASE_URL: z.string().min(1),
    SITE_URL: z.url().refine(url => url.endsWith('/'), 'must end with a slash'),
    API_URL: z.url(),
    GOOGLE_CLIENT_ID: z.string().min(1),
    GOOGLE_CLIENT_SECRET: z.string().min(1),
    GOOGLE_ISSUER: z.url().default('https://accounts.google.com'), // changed only for testing
    HOST: z.string().default('127.0.0.1'), // only this computer, as a web server such as Caddy sits in front
    PORT: z.coerce.number().default(3000),
    BACKUPS_DIR: z.string().optional() // where src/backup.ts keeps them
});

export type Config = z.infer<typeof settings>;

export function readConfig(environment: NodeJS.ProcessEnv): Config {
    const result = settings.safeParse(environment);
    // Names the settings at fault, but never prints their values.
    if (!result.success) throw new Error(`Check these settings:\n${z.prettifyError(result.error)}`);
    return result.data;
}
