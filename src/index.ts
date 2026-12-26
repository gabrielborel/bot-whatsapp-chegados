import { startBot } from './connection.js';
import { store } from './db.js';

const bot = await startBot();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    console.log('Desligando...');
    await bot.stop();
    store.close();
    process.exit(0);
  });
}
