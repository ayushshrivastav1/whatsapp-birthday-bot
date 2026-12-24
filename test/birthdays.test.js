import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  isBirthdayToday,
  isLeapYear,
  loadBirthdays,
  normalizePhone,
  parseBirthday,
  parseCsvLine,
  renderMessage,
} from '../src/birthdays.js';
import { SentStore } from '../src/store.js';

test('parseCsvLine handles quoted fields and escaped quotes', () => {
  const row = parseCsvLine('Aarav,919876543210,1998-12-24,"Happy Birthday, ""Champ""!",true');
  assert.deepEqual(row, ['Aarav', '919876543210', '1998-12-24', 'Happy Birthday, "Champ"!', 'true']);
});

test('normalizePhone strips spaces, dashes, and plus sign', () => {
  assert.equal(normalizePhone('+91 98765-43210'), '919876543210');
});

test('parseBirthday parses YYYY-MM-DD and MM-DD', () => {
  assert.deepEqual(parseBirthday('1998-12-24'), { birthYear: 1998, month: 12, day: 24 });
  assert.deepEqual(parseBirthday('01-15'), { birthYear: null, month: 1, day: 15 });
  assert.equal(parseBirthday('2000-13-01'), null);
});

test('isBirthdayToday handles Feb 29 leap year fallback', () => {
  const feb29 = { birthYear: 2000, month: 2, day: 29 };
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2026), false);
  assert.equal(isBirthdayToday(feb29, { year: 2024, month: 2, day: 28 }), false);
  assert.equal(isBirthdayToday(feb29, { year: 2024, month: 2, day: 29 }), true);
  assert.equal(isBirthdayToday(feb29, { year: 2026, month: 2, day: 28 }), true);
});

test('renderMessage replaces {name} and {age}', () => {
  const msg = renderMessage(
    { name: 'Aarav', birthday: { birthYear: 1998, month: 12, day: 24 }, message: 'Happy {age}th Birthday {name}!' },
    { year: 2026, month: 12, day: 24 },
    'Default {name}'
  );
  assert.equal(msg, 'Happy 28th Birthday Aarav!');
});

test('loadBirthdays validates rows and collects warnings', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-test-'));
  const csvPath = path.join(tmpDir, 'birthdays.csv');
  fs.writeFileSync(
    csvPath,
    [
      'name,phone,birthday,message,enabled',
      'Aarav,+91 9876543210,1998-12-24,"Hi {name}",true',
      'BadPhone,123,12-24,,true',
      'Disabled,919111222333,12-24,,false',
    ].join('\n'),
    'utf8'
  );
  const { entries, warnings } = loadBirthdays(csvPath);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].phone, '919876543210');
  assert.equal(entries[0].enabled, true);
  assert.equal(entries[1].enabled, false);
  assert.equal(warnings.length, 1);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('SentStore prevents duplicate sends in the same year', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bday-store-'));
  const storePath = path.join(tmpDir, 'sent_log.json');
  const store = new SentStore(storePath);
  const entry = { id: '919876543210:12-24', name: 'Aarav', phone: '919876543210' };

  assert.equal(store.hasSent(2026, entry.id), false);
  store.markSent(2026, entry, 'Happy Birthday!');
  assert.equal(store.hasSent(2026, entry.id), true);
  assert.equal(store.hasSent(2027, entry.id), false);

  const reloaded = new SentStore(storePath);
  assert.equal(reloaded.hasSent(2026, entry.id), true);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
