import pino from 'pino';
import { config } from './config.js';
import { BirthdayScheduler } from './scheduler.js';
import { startHttpServer } from './server.js';
import { SentStore } from './store.js';
import { WhatsAppClient } from './whatsapp.js';

const args = new Set(process.argv.slice(2));
const isDryRun = args.has('--dry-run');
const isCheckNow = args.has('--check-now');

const logger = pino({ level: config.logLevel });
const store = new SentStore(config.sentLogPath);

async function main() {
  if (isDryRun) {
    const scheduler = new BirthdayScheduler({ config, whatsapp: null, store, logger });
    await scheduler.runCheck({ dryRun: true });
    return;
  }

  const whatsapp = new WhatsAppClient({ authDir: config.authDir, logger });
  const scheduler = new BirthdayScheduler({ config, whatsapp, store, logger });
  const server = startHttpServer({ config, whatsapp, store, logger });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down birthday bot...');
    scheduler.stop();
    await whatsapp.stop();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  await whatsapp.connect();

  if (isCheckNow) {
    await whatsapp.waitUntilReady(120_000);
    await scheduler.runCheck({ dryRun: false });
    await shutdown('check-now-complete');
    return;
  }

  scheduler.start();

  if (scheduler.shouldCatchUpNow()) {
    whatsapp
      .waitUntilReady(180_000)
      .then(() => scheduler.runCheck({ dryRun: false }))
      .catch((err) => logger.warn({ err: err.message }, 'Startup catch-up check skipped.'));
  }
}

main().catch((err) => {
  logger.error({ err }, 'Fatal error starting birthday bot.');
  process.exit(1);
});
