// Hub de Harvey Home: sirve el dashboard, los datos de los widgets y el endpoint de voz.
// Node >= 22. Configuración en .env (ver .env.example).
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

const haProxy = require('./ha-proxy');
const voice = require('./voice/pipeline');
const widgets = require('./widgets');

// ---------- Configuración ----------

const tls = process.env.TLS_CERT && process.env.TLS_KEY
  ? { cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) }
  : null;

const PORT = Number(process.env.PORT) || (tls ? 8443 : 8080);
const HTTP_PORT = Number(process.env.HTTP_PORT) || 8080; // solo con HTTPS: /ca.crt y redirección
const CA_CERT = process.env.CA_CERT;
const HA_URL = process.env.HA_URL;
const HA_PROXY_PORT = Number(process.env.HA_PROXY_PORT) || 8124;

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

// ---------- Utilidades HTTP ----------

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Audio demasiado grande'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveStatic(pathname, res) {
  const filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404).end('No encontrado');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

// Con HTTPS, HA se sirve a través del proxy; sin HTTPS, la tablet va directa a HA.
function homeAssistantAccess() {
  if (!HA_URL) return null;
  return tls
    ? { protocol: 'https', port: HA_PROXY_PORT }
    : { protocol: 'http', port: Number(new URL(HA_URL).port) || 80 };
}

// ---------- Rutas ----------
//
//   GET  /api/health                 estado y proveedores activos
//   GET  /api/config                 configuración que necesita la web
//   POST /api/voice                  audio WAV -> { transcript, reply, audio }
//   GET  /api/w/<widget>[?params]    datos de un widget
//   GET  /api/w/<widget>/<fichero>   ficheros de un widget (p. ej. fotos)
//   GET  /*                          la web (public/)

async function handle(req, res) {
  const url = new URL('http://x' + req.url);
  const { pathname } = url;
  let match;

  if (req.method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true, voice: voice.describe(), widgets: widgets.list() });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/config') {
    sendJson(res, 200, { homeAssistant: homeAssistantAccess() });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/voice') {
    const audio = await readBody(req, MAX_AUDIO_BYTES);
    if (!audio.length) {
      sendJson(res, 400, { error: 'No ha llegado audio' });
      return;
    }
    sendJson(res, 200, await voice.run(audio, req.headers['content-type'] || 'audio/wav'));
    return;
  }

  if (req.method === 'GET' && (match = pathname.match(/^\/api\/w\/([a-z0-9-]+)\/([A-Za-z0-9._-]+)$/))) {
    const file = await widgets.asset(match[1], match[2]);
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': file.type,
      'Cache-Control': file.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(file.data);
    return;
  }

  if (req.method === 'GET' && (match = pathname.match(/^\/api\/w\/([a-z0-9-]+)$/))) {
    const data = await widgets.get(match[1], Object.fromEntries(url.searchParams));
    if (data === undefined) sendJson(res, 404, { error: 'Widget desconocido' });
    else sendJson(res, 200, data);
    return;
  }

  if (req.method === 'GET') {
    serveStatic(pathname, res);
    return;
  }

  res.writeHead(405).end();
}

function onRequest(req, res) {
  handle(req, res).catch((err) => {
    console.error(`[${req.method} ${req.url}]`, err);
    if (!res.headersSent) sendJson(res, err.status || 500, { error: err.message });
  });
}

// ---------- Arranque ----------

const lanIps = Object.values(os.networkInterfaces())
  .flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal)
  .map((i) => i.address);

const scheme = tls ? 'https' : 'http';
const server = tls ? https.createServer(tls, onRequest) : http.createServer(onRequest);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Harvey Home escuchando en ${scheme}://localhost:${PORT}`);
  lanIps.forEach((ip) => console.log(`  desde la tablet: ${scheme}://${ip}:${PORT}`));
  console.log('voz:', voice.describe());
  if (HA_URL) console.log(`home assistant: ${HA_URL}` + (tls ? ` (por HTTPS en :${HA_PROXY_PORT})` : ''));
});

if (tls) {
  // Puerto HTTP auxiliar: entrega el certificado raíz para instalarlo en la tablet
  // (/ca.crt) y redirige todo lo demás a HTTPS.
  http.createServer((req, res) => {
    if (new URL('http://x' + req.url).pathname === '/ca.crt' && CA_CERT) {
      res.writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="harvey-ca.crt"',
      });
      fs.createReadStream(CA_CERT).pipe(res);
      return;
    }
    const host = (req.headers.host || 'localhost').replace(/:\d+$/, '');
    res.writeHead(301, { Location: `https://${host}:${PORT}${req.url}` });
    res.end();
  }).listen(HTTP_PORT, '0.0.0.0', () => {
    if (CA_CERT) lanIps.forEach((ip) => console.log(`  certificado para la tablet: http://${ip}:${HTTP_PORT}/ca.crt`));
  });

  if (HA_URL) haProxy.start({ port: HA_PROXY_PORT, target: HA_URL, tls });
}
