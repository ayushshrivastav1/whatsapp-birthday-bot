import fs from 'node:fs';
import path from 'node:path';

/**
 * Persistent JSON store tracking sent birthday wishes so no person
 * receives duplicate wishes in the same calendar year.
 */
export class SentStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.data = { sent: {} };
    this.load();
  }

  load() {
    if (!fs.existsSync(this.filePath)) {
      this.data = { sent: {} };
      return;
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.sent === 'object') {
        this.data = parsed;
      }
    } catch {
      this.data = { sent: {} };
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  makeKey(year, entryId) {
    return `${year}:${entryId}`;
  }

  hasSent(year, entryId) {
    return Boolean(this.data.sent[this.makeKey(year, entryId)]);
  }

  markSent(year, entry, message) {
    this.data.sent[this.makeKey(year, entry.id)] = {
      name: entry.name,
      phone: entry.phone,
      sentAt: new Date().toISOString(),
      messagePreview: message.slice(0, 120),
    };
    this.save();
  }

  recent(limit = 20) {
    return Object.entries(this.data.sent)
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)))
      .slice(0, limit);
  }
}
