import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import { connect, migrate } from './database.ts';

const config = readConfig(process.env);
const pool = connect(config.DATABASE_URL);
await migrate(pool);

const server = createApp(config, pool).listen(config.PORT, config.HOST, () => {
    console.log(`The API is ready on port ${config.PORT}`);
});

// systemd asks nicely before stopping the API, so finish what is under way first.
process.on('SIGTERM', () => {
    server.close(() => pool.end());
});
