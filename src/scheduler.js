import cron from 'node-cron';
import { getNowParts, isBirthdayToday, loadBirthdays, renderMessage } from './birthdays.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(min, max) {
  if (max <= min) return min;
  return min + Math.floor(Math.random() * (max - min + 1));
}

export class BirthdayScheduler {
  constructor({ config, whatsapp, store, logger }) {
    this.config = config;
    this.whatsapp = whatsapp;
    this.store = store;
    this.logger = logger;
    this.task = null;
    this.running = false;
  }

  async runCheck({ dryRun = false, force = false } = {}) {
    if (this.running) {
      this.logger.warn('Birthday check already in progress; skipping overlapping run.');
      return { skipped: true };
    }
    this.running = true;

    try {
      const nowParts = getNowParts(this.config.timezone);
      const { entries, warnings } = loadBirthdays(this.config.birthdaysCsvPath);

      for (const warning of warnings) {
        this.logger.warn(warning);
      }

      const due = entries.filter((entry) => entry.enabled && isBirthdayToday(entry.birthday, nowParts));
      const pending = due.filter((entry) => force || !this.store.hasSent(nowParts.year, entry.id));

      this.logger.info(
        { date: nowParts.dateKey, timezone: this.config.timezone, total: entries.length, due: due.length, pending: pending.length, dryRun },
        'Birthday check evaluated.'
      );

      if (pending.length === 0) {
        return { date: nowParts.dateKey, sent: [], failed: [], skipped: 0 };
      }

      const sent = [];
      const failed = [];

      for (let i = 0; i < pending.length; i += 1) {
        const entry = pending[i];
        const message = renderMessage(entry, nowParts, this.config.defaultMessage);

        if (dryRun) {
          this.logger.info({ name: entry.name, phone: entry.phone, message }, '[DRY RUN] Would send birthday wish.');
          sent.push({ name: entry.name, phone: entry.phone, dryRun: true });
          continue;
        }

        try {
          if (this.whatsapp.getState().status !== 'connected') {
            this.logger.info('Waiting for WhatsApp connection before sending...');
            await this.whatsapp.waitUntilReady(60_000);
          }

          await this.whatsapp.sendText(entry.phone, message);
          this.store.markSent(nowParts.year, entry, message);
          sent.push({ name: entry.name, phone: entry.phone });
          this.logger.info({ name: entry.name, phone: entry.phone }, 'Birthday wish sent successfully.');
        } catch (err) {
          failed.push({ name: entry.name, phone: entry.phone, error: err.message });
          this.logger.error({ name: entry.name, phone: entry.phone, err: err.message }, 'Failed to send birthday wish.');
        }

        if (i < pending.length - 1) {
          const delayMs = randomBetween(this.config.sendDelayMinMs, this.config.sendDelayMaxMs);
          if (delayMs > 0) await sleep(delayMs);
        }
      }

      if (!dryRun && this.config.notifySelfPhone && (sent.length > 0 || failed.length > 0)) {
        const lines = [`Birthday Bot Summary (${nowParts.dateKey}):`];
        if (sent.length > 0) {
          lines.push(`Sent (${sent.length}): ${sent.map((s) => s.name).join(', ')}`);
        }
        if (failed.length > 0) {
          lines.push(`Failed (${failed.length}): ${failed.map((f) => `${f.name} (${f.error})`).join(', ')}`);
        }
        try {
          await this.whatsapp.sendText(this.config.notifySelfPhone, lines.join('\n'));
        } catch (err) {
          this.logger.warn({ err: err.message }, 'Could not send self-summary notification.');
        }
      }

      return { date: nowParts.dateKey, sent, failed };
    } finally {
      this.running = false;
    }
  }

  start() {
    this.task = cron.schedule(
      this.config.cronExpression,
      () => {
        this.runCheck().catch((err) => this.logger.error({ err }, 'Scheduled birthday check failed.'));
      },
      { timezone: this.config.timezone }
    );
    this.logger.info(
      { cron: this.config.cronExpression, time: this.config.sendTime.formatted, timezone: this.config.timezone },
      'Daily birthday scheduler started.'
    );
  }

  shouldCatchUpNow() {
    if (!this.config.catchUpOnStart) return false;
    const nowParts = getNowParts(this.config.timezone);
    const nowMinutes = nowParts.hour * 60 + nowParts.minute;
    const targetMinutes = this.config.sendTime.hour * 60 + this.config.sendTime.minute;
    return nowMinutes >= targetMinutes;
  }

  stop() {
    this.task?.stop();
  }
}
