import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

function parseIntEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBoolEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(raw).trim().toLowerCase());
}

function parseSendTime(raw) {
  const match = String(raw || '09:00').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid SEND_TIME "${raw}". Expected 24-hour HH:MM format (e.g. 09:00).`);
  }
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`Invalid SEND_TIME "${raw}". Hour must be 0-23 and minute 0-59.`);
  }
  return { hour, minute, formatted: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` };
}

const dataDir = path.resolve(process.env.DATA_DIR || './data');
const sendTime = parseSendTime(process.env.SEND_TIME || '09:00');

export const config = {
  timezone: (process.env.TIMEZONE || 'Asia/Kolkata').trim(),
  sendTime,
  cronExpression: `${sendTime.minute} ${sendTime.hour} * * *`,
  dataDir,
  authDir: path.join(dataDir, 'auth_info'),
  sentLogPath: path.join(dataDir, 'sent_log.json'),
  birthdaysCsvPath: path.resolve(process.env.BIRTHDAYS_CSV || './birthdays.csv'),
  defaultMessage:
    process.env.DEFAULT_MESSAGE ||
    'Happy Birthday, {name}! Wishing you a wonderful year ahead filled with joy, good health, and success.',
  sendDelayMinMs: Math.max(0, parseIntEnv('SEND_DELAY_MIN_MS', 4000)),
  sendDelayMaxMs: Math.max(0, parseIntEnv('SEND_DELAY_MAX_MS', 9000)),
  catchUpOnStart: parseBoolEnv('CATCH_UP_ON_START', true),
  port: parseIntEnv('PORT', 3000),
  adminToken: (process.env.ADMIN_TOKEN || '').trim(),
  notifySelfPhone: String(process.env.NOTIFY_SELF_PHONE || '').replace(/\D/g, ''),
  logLevel: (process.env.LOG_LEVEL || 'info').trim(),
};
