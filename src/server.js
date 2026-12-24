import http from 'node:http';
import QRCode from 'qrcode';
import { getNowParts } from './birthdays.js';

function isAuthorized(reqUrl, adminToken) {
  if (!adminToken) return true;
  return reqUrl.searchParams.get('token') === adminToken;
}

export function startHttpServer({ config, whatsapp, store, logger }) {
  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (reqUrl.pathname === '/health') {
      const state = whatsapp.getState();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          whatsapp: state.status,
          timezone: config.timezone,
          sendTime: config.sendTime.formatted,
        })
      );
      return;
    }

    if (reqUrl.pathname === '/status') {
      if (!isAuthorized(reqUrl, config.adminToken)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unauthorized. Pass ?token=ADMIN_TOKEN' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify(
          {
            now: getNowParts(config.timezone),
            schedule: {
              timezone: config.timezone,
              sendTime: config.sendTime.formatted,
              cron: config.cronExpression,
            },
            whatsapp: whatsapp.getState(),
            recentSent: store.recent(20),
          },
          null,
          2
        )
      );
      return;
    }

    if (reqUrl.pathname === '/qr' || reqUrl.pathname === '/') {
      if (config.adminToken && reqUrl.pathname === '/qr' && !isAuthorized(reqUrl, config.adminToken)) {
        res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<h1>401 Unauthorized</h1><p>Open <code>/qr?token=YOUR_ADMIN_TOKEN</code></p>');
        return;
      }

      const state = whatsapp.getState();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });

      if (state.connected) {
        res.end(`<!doctype html>
<html><head><title>Birthday Bot — Connected</title><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:system-ui,sans-serif;max-width:480px;margin:48px auto;padding:0 16px;text-align:center;">
  <h2 style="color:#15803d;">WhatsApp Connected</h2>
  <p>Your birthday bot is running in the cloud and will send wishes daily at <strong>${config.sendTime.formatted}</strong> (${config.timezone}).</p>
  <p style="color:#6b7280;font-size:14px;">Even when your laptop is offline, wishes will be sent automatically from your linked number.</p>
</body></html>`);
        return;
      }

      if (whatsapp.latestQr) {
        const dataUrl = await QRCode.toDataURL(whatsapp.latestQr, { width: 320, margin: 2 });
        res.end(`<!doctype html>
<html><head><title>Scan WhatsApp QR — Birthday Bot</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="15"></head>
<body style="font-family:system-ui,sans-serif;max-width:480px;margin:48px auto;padding:0 16px;text-align:center;">
  <h2>Link Your WhatsApp Number</h2>
  <p>Open WhatsApp on your phone → <strong>Linked Devices</strong> → <strong>Link a Device</strong> → scan this code:</p>
  <img src="${dataUrl}" alt="WhatsApp QR Code" style="width:280px;height:280px;border:1px solid #e5e7eb;border-radius:12px;padding:8px;" />
  <p style="color:#6b7280;font-size:13px;">Page auto-refreshes every 15 seconds until connected.</p>
</body></html>`);
        return;
      }

      res.end(`<!doctype html>
<html><head><title>Birthday Bot — Starting</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="5"></head>
<body style="font-family:system-ui,sans-serif;max-width:480px;margin:48px auto;padding:0 16px;text-align:center;">
  <h2>Starting WhatsApp Connection...</h2>
  <p>Current status: <strong>${state.status}</strong></p>
  <p style="color:#6b7280;font-size:13px;">This page refreshes automatically every 5 seconds.</p>
</body></html>`);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.listen(config.port, () => {
    logger.info({ port: config.port }, `Status & QR server listening on port ${config.port}`);
  });

  return server;
}
