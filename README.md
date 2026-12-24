# WhatsApp Birthday Automation Bot (Works When Your Laptop Is Offline)

Automatically sends personalized WhatsApp birthday wishes **from your own WhatsApp number** every day at your chosen time — even when your laptop is completely turned off.

## How it works

1. Uses **WhatsApp Multi-Device** via [`@whiskeysockets/baileys`](https://github.com/WhiskeySockets/Baileys) (lightweight WebSocket client, ~60 MB RAM, no Chromium needed).
2. You scan a QR code **once** (either in the terminal or in your browser at `/qr`).
3. When deployed to an always-on cloud container (**Railway**, **Render**, **Fly.io**, or a VPS), it stays linked 24/7 and automatically sends birthday wishes from your number even while your laptop is offline.
4. Stores sent history in `data/sent_log.json` so no one ever receives duplicate wishes in the same year.
5. Handles **leap-year birthdays** (`02-29` sends on `02-28` in non-leap years).
6. Includes an optional `NOTIFY_SELF_PHONE` summary message sent to you after wishes go out.

> **Important note:** Baileys is an unofficial WhatsApp Web client. For normal low-volume personal use (a handful of birthday wishes per day with built-in random delays), it works reliably. Avoid bulk/spam messaging. If you ever need an officially sanctioned business setup, use Meta's WhatsApp Cloud API with a dedicated business number.

---

## 1. Add your birthdays

Edit [`birthdays.csv`](birthdays.csv):

```csv
name,phone,birthday,message,enabled
Aarav Sharma,919876543210,1998-12-24,"Happy Birthday {name}! Hope you have an amazing {age}th birthday!",true
Priya Verma,919123456789,01-15,"Happy Birthday {name}! Wishing you a fantastic year ahead!",true
Rohan Patel,+91 99887 76655,2000-02-29,,true
```

- `phone`: Always include the country code (e.g., `91` for India, `1` for US). Spaces, `+`, and dashes are stripped automatically.
- `birthday`: `YYYY-MM-DD` (enables `{age}`) or `MM-DD`.
- `message`: Leave blank to use `DEFAULT_MESSAGE` from `.env`.
- `enabled`: Set `true` to send, `false` to skip.

*(Sample rows in `birthdays.csv` start as `false` so you don't accidentally send test messages.)*

---

## 2. Test locally first

```bash
npm install
cp .env.example .env
npm test
npm run dry-run
```

To link and test sending right away on your PC:

```bash
npm start
```

Open `http://localhost:3000/qr` (or scan the QR printed in the terminal):
**WhatsApp on phone → Linked Devices → Link a Device → Scan QR.**

---

## 3. Run 24/7 while your laptop is offline (Cloud Deployment)

Because you want wishes sent when your laptop is **off**, host this container on any always-on cloud service with a **persistent disk** mounted at `/data` (so your WhatsApp session and `sent_log.json` survive restarts).

### Option A: Railway (Easiest)
1. Push `birthday-whatsapp-bot/` to a private GitHub repo.
2. Create a new project on [Railway](https://railway.app) → **Deploy from GitHub repo** (it auto-detects `Dockerfile` and `railway.toml`).
3. Add a **Volume** mounted at `/data`.
4. Set environment variables:
   - `TIMEZONE=Asia/Kolkata`
   - `SEND_TIME=09:00`
   - `DATA_DIR=/data`
   - `ADMIN_TOKEN=<any-long-random-secret>`
   - `NOTIFY_SELF_PHONE=<your-number-with-country-code>` *(optional)*
5. Open `https://<your-railway-url>/qr?token=<ADMIN_TOKEN>` and scan the QR code once.
6. Done! You can now shut down your laptop — the bot sends wishes daily from your number.

### Option B: Render
1. Push `birthday-whatsapp-bot/` to a private GitHub repo.
2. In Render, create a **Blueprint** using `render.yaml` (includes a 1 GB persistent disk at `/data`).
3. Open `https://<your-render-url>/qr?token=<ADMIN_TOKEN>` and scan the QR code once.

### Option C: Any VPS (Oracle Free Tier, DigitalOcean, etc.)
```bash
docker build -t birthday-bot .
docker run -d --name birthday-bot --restart unless-stopped \
  -p 3000:3000 \
  -v $(pwd)/data:/data \
  -v $(pwd)/birthdays.csv:/app/birthdays.csv:ro \
  -e TIMEZONE=Asia/Kolkata \
  -e SEND_TIME=09:00 \
  -e ADMIN_TOKEN=your-secret \
  birthday-bot
```

---

## Useful Endpoints & Commands

| Endpoint / Command | Purpose |
| --- | --- |
| `GET /health` | Uptime check (`ok`, WhatsApp status, schedule) |
| `GET /qr?token=...` | Scannable QR page for one-time phone linking |
| `GET /status?token=...` | Connection state + last 20 sent birthday wishes |
| `npm run dry-run` | Preview who would receive a wish today (no messages sent) |
| `npm run check-now` | Connect, send today's unsent wishes immediately, and exit |
| `npm test` | Run unit tests |
