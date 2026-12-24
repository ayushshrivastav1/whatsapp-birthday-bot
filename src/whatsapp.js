import fs from 'node:fs';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcodeTerminal from 'qrcode-terminal';

export class WhatsAppClient {
  constructor({ authDir, logger }) {
    this.authDir = authDir;
    this.logger = logger;
    this.sock = null;
    this.status = 'starting';
    this.latestQr = null;
    this.connectedUser = null;
    this.lastError = null;
    this.stopped = false;
    this.reconnectTimer = null;
    this.readyResolvers = [];
  }

  getState() {
    return {
      status: this.status,
      connected: this.status === 'connected',
      user: this.connectedUser,
      hasQr: Boolean(this.latestQr),
      lastError: this.lastError,
    };
  }

  waitUntilReady(timeoutMs = 120_000) {
    if (this.status === 'connected') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.readyResolvers = this.readyResolvers.filter((fn) => fn !== onReady);
        reject(new Error('Timed out waiting for WhatsApp connection.'));
      }, timeoutMs);
      const onReady = () => {
        clearTimeout(timer);
        resolve();
      };
      this.readyResolvers.push(onReady);
    });
  }

  async connect() {
    if (this.stopped) return;
    fs.mkdirSync(this.authDir, { recursive: true });

    this.status = 'connecting';
    const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
    const { version } = await fetchLatestBaileysVersion();

    const baileysLogger = pino({ level: 'silent' });
    this.sock = makeWASocket({
      version,
      auth: state,
      logger: baileysLogger,
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      browser: ['Birthday Bot', 'Chrome', '1.0.0'],
    });

    this.sock.ev.on('creds.update', saveCreds);

    this.sock.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        this.latestQr = qr;
        this.status = 'qr_required';
        this.logger.info('WhatsApp QR code ready. Scan it in terminal or open /qr in your browser.');
        qrcodeTerminal.generate(qr, { small: true });
      }

      if (connection === 'open') {
        this.status = 'connected';
        this.latestQr = null;
        this.lastError = null;
        this.connectedUser = this.sock?.user?.id || null;
        this.logger.info({ user: this.connectedUser }, 'WhatsApp connected and ready.');
        const resolvers = this.readyResolvers;
        this.readyResolvers = [];
        for (const resolve of resolvers) resolve();
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        this.lastError = lastDisconnect?.error?.message || `Closed (code ${statusCode ?? 'unknown'})`;
        this.connectedUser = null;

        if (this.stopped) {
          this.status = 'stopped';
          return;
        }

        if (loggedOut) {
          this.status = 'logged_out';
          this.latestQr = null;
          this.logger.error(
            'WhatsApp session was logged out from your phone. Delete data/auth_info and restart to scan a new QR code.'
          );
          return;
        }

        this.status = 'reconnecting';
        this.logger.warn({ statusCode, error: this.lastError }, 'WhatsApp disconnected. Reconnecting in 5s...');
        this.reconnectTimer = setTimeout(() => {
          this.connect().catch((err) => {
            this.lastError = err.message;
            this.logger.error({ err }, 'Reconnect attempt failed.');
          });
        }, 5000);
      }
    });
  }

  /**
   * Send a plain text WhatsApp message to an international digits-only phone number.
   */
  async sendText(phoneDigits, text) {
    if (!this.sock || this.status !== 'connected') {
      throw new Error(`WhatsApp is not connected (status: ${this.status}).`);
    }

    const results = await this.sock.onWhatsApp(phoneDigits);
    const match = Array.isArray(results) ? results.find((r) => r.exists) : null;
    if (!match) {
      throw new Error(`Phone number ${phoneDigits} is not registered on WhatsApp.`);
    }

    return this.sock.sendMessage(match.jid, { text });
  }

  async stop() {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      this.sock?.end(undefined);
    } catch {
      // Ignore close errors during shutdown
    }
    this.status = 'stopped';
  }
}
