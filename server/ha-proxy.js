// Publica Home Assistant por HTTPS en otro puerto, con el mismo certificado del hub.
// Hace falta porque Harvey va por HTTPS y el navegador no deja meter una página
// HTTP (HA) en un iframe de una página HTTPS. Reenvía también el WebSocket de HA.
// Un puerto propio y no una subruta: la interfaz de HA tiene que vivir en la raíz.
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');

function start({ port, target, tls }) {
  const upstream = new URL(target);
  const upstreamPort = Number(upstream.port) || 80;

  function headersFor(req) {
    return { ...req.headers, host: upstream.host };
  }

  const server = https.createServer(tls, (req, res) => {
    const proxied = http.request({
      host: upstream.hostname,
      port: upstreamPort,
      method: req.method,
      path: req.url,
      headers: headersFor(req),
    }, (upRes) => {
      res.writeHead(upRes.statusCode, upRes.headers);
      upRes.pipe(res);
    });
    proxied.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<body style="background:#000;color:#fff;font:20px sans-serif;display:flex;align-items:center;'
        + 'justify-content:center;height:100vh;margin:0">Home Assistant no responde</body>');
    });
    req.pipe(proxied);
  });

  // WebSocket (/api/websocket): se reenvía la petición de upgrade tal cual y se
  // conectan los dos sockets.
  server.on('upgrade', (req, socket, head) => {
    const up = net.connect(upstreamPort, upstream.hostname, () => {
      const headers = headersFor(req);
      const lines = Object.keys(headers).map((name) => `${name}: ${headers[name]}`);
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
      if (head && head.length) up.write(head);
      socket.pipe(up).pipe(socket);
    });
    up.on('error', () => socket.destroy());
    socket.on('error', () => up.destroy());
  });

  server.listen(port, '0.0.0.0');
  return server;
}

module.exports = { start };
