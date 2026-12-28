// Runs the API on your own computer, with a stand-in for Google. Needs `npm run db` first.
import { createApp } from '../src/app.ts';
import { readConfig } from '../src/config.ts';
import { connect, migrate } from '../src/database.ts';
import { startGoogle } from './google.ts';

const google = await startGoogle(3001);
const config = readConfig({
    DATABASE_URL: 'postgresql://just_games:local-only@localhost:5433/just_games',
    SITE_URL: 'http://localhost:8000/',
    API_URL: 'http://localhost:3000',
    GOOGLE_CLIENT_ID: 'local',
    GOOGLE_CLIENT_SECRET: 'local',
    GOOGLE_ISSUER: google.url,
    ...process.env
});
const pool = connect(config.DATABASE_URL);
await migrate(pool);
createApp(config, pool).listen(config.PORT, config.HOST, () => {
    console.log(`The API is ready. Open the site at ${config.SITE_URL}`);
});
