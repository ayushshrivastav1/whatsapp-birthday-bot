import fs from 'node:fs';

/**
 * Parse a single RFC-4180 CSV line (handles quoted fields and escaped quotes).
 */
export function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

/**
 * Normalize a phone number to WhatsApp digits-only international format.
 */
export function normalizePhone(raw) {
  return String(raw || '').replace(/\D/g, '');
}

/**
 * Parse birthday in YYYY-MM-DD or MM-DD format.
 */
export function parseBirthday(raw) {
  const cleaned = String(raw || '').trim();
  const full = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (full) {
    const birthYear = Number.parseInt(full[1], 10);
    const month = Number.parseInt(full[2], 10);
    const day = Number.parseInt(full[3], 10);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return { birthYear, month, day };
  }

  const short = cleaned.match(/^(\d{1,2})-(\d{1,2})$/);
  if (short) {
    const month = Number.parseInt(short[1], 10);
    const day = Number.parseInt(short[2], 10);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return { birthYear: null, month, day };
  }

  return null;
}

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Return current date/time parts in the specified IANA timezone.
 */
export function getNowParts(timezone, date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: Number.parseInt(parts.year, 10),
    month: Number.parseInt(parts.month, 10),
    day: Number.parseInt(parts.day, 10),
    hour: Number.parseInt(parts.hour, 10),
    minute: Number.parseInt(parts.minute, 10),
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

/**
 * Check if a parsed birthday matches the given date.
 * Handles Feb 29 birthdays on Feb 28 during non-leap years.
 */
export function isBirthdayToday(birthday, nowParts) {
  if (!birthday) return false;
  if (birthday.month === nowParts.month && birthday.day === nowParts.day) {
    return true;
  }
  if (
    birthday.month === 2 &&
    birthday.day === 29 &&
    !isLeapYear(nowParts.year) &&
    nowParts.month === 2 &&
    nowParts.day === 28
  ) {
    return true;
  }
  return false;
}

/**
 * Render a birthday message template with {name} and {age}.
 */
export function renderMessage(entry, nowParts, defaultMessage) {
  const template = (entry.message && entry.message.trim()) || defaultMessage;
  const age = entry.birthday.birthYear ? nowParts.year - entry.birthday.birthYear : '';
  return template
    .replaceAll('{name}', entry.name)
    .replaceAll('{age}', age !== '' ? String(age) : '')
    .trim();
}

/**
 * Load and validate contacts from birthdays.csv.
 */
export function loadBirthdays(csvPath) {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Birthday CSV file not found at: ${csvPath}`);
  }

  const content = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/).filter((line) => line.trim() !== '' && !line.trim().startsWith('#'));

  if (lines.length === 0) {
    return { entries: [], warnings: ['CSV file is empty.'] };
  }

  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const nameIdx = header.indexOf('name');
  const phoneIdx = header.indexOf('phone');
  const birthdayIdx = header.indexOf('birthday');
  const messageIdx = header.indexOf('message');
  const enabledIdx = header.indexOf('enabled');

  if (nameIdx === -1 || phoneIdx === -1 || birthdayIdx === -1) {
    throw new Error('CSV header must include at least: name,phone,birthday');
  }

  const entries = [];
  const warnings = [];

  for (let i = 1; i < lines.length; i += 1) {
    const row = parseCsvLine(lines[i]);
    const rowNum = i + 1;
    const name = (row[nameIdx] || '').trim();
    const phone = normalizePhone(row[phoneIdx]);
    const birthday = parseBirthday(row[birthdayIdx]);
    const message = messageIdx >= 0 ? (row[messageIdx] || '').trim() : '';
    const enabledRaw = enabledIdx >= 0 ? (row[enabledIdx] || '').trim().toLowerCase() : 'true';
    const enabled = !['false', '0', 'no', 'off'].includes(enabledRaw);

    if (!name) {
      warnings.push(`Row ${rowNum}: skipped (missing name).`);
      continue;
    }
    if (!phone || phone.length < 8) {
      warnings.push(`Row ${rowNum} (${name}): skipped (invalid phone "${row[phoneIdx] || ''}").`);
      continue;
    }
    if (!birthday) {
      warnings.push(`Row ${rowNum} (${name}): skipped (invalid birthday "${row[birthdayIdx] || ''}", use YYYY-MM-DD or MM-DD).`);
      continue;
    }

    entries.push({
      rowNum,
      name,
      phone,
      birthday,
      message,
      enabled,
      id: `${phone}:${String(birthday.month).padStart(2, '0')}-${String(birthday.day).padStart(2, '0')}`,
    });
  }

  return { entries, warnings };
}
