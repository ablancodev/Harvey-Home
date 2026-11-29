// Lanza whisper-server con la configuración del .env (npm no carga el .env por sí solo).
const { spawn } = require('node:child_process');
const fs = require('node:fs');

const model = process.env.WHISPER_MODEL;
if (!model || !fs.existsSync(model)) {
  console.error(`WHISPER_MODEL no apunta a un modelo existente: "${model || ''}". Revísalo en .env`);
  process.exit(1);
}

const port = new URL(process.env.WHISPER_URL || 'http://127.0.0.1:8178/inference').port || '8178';

const child = spawn('whisper-server', ['-m', model, '-l', 'es', '--host', '127.0.0.1', '--port', port], {
  stdio: 'inherit',
});
child.on('error', (err) => {
  console.error(err.code === 'ENOENT' ? 'No encuentro whisper-server: brew install whisper-cpp' : err.message);
  process.exit(1);
});
child.on('exit', (code) => process.exit(code === null ? 1 : code));
