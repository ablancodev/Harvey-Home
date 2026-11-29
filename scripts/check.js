// Comprobación rápida antes de subir cambios: sintaxis de todo el JS y que el JS
// de la web no use sintaxis que el Chrome de Android 5/6 no entiende.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DIRS = ['server', 'scripts', 'public/js'];

// En el navegador de la tablet: nada de ?. ni ?? ni módulos ES.
const MODERN = [
  { re: /\?\.[\w$[(]/, what: 'encadenamiento opcional (?.)' },
  { re: /\?\?/, what: 'operador ??' },
  { re: /^\s*(import|export)\s/m, what: 'módulos ES (import/export)' },
];

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return files(full);
    return e.name.endsWith('.js') ? [full] : [];
  });
}

let failed = 0;
for (const dir of DIRS) {
  for (const file of files(path.join(ROOT, dir))) {
    const rel = path.relative(ROOT, file);
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      failed++;
      console.error(`✗ ${rel}\n${err.stderr}`);
      continue;
    }
    if (dir === 'public/js') {
      // Sin comentarios ni cadenas para no dar falsos positivos.
      const code = fs.readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');
      for (const { re, what } of MODERN) {
        if (re.test(code)) {
          failed++;
          console.error(`✗ ${rel}: usa ${what}, no funciona en la tablet`);
        }
      }
    }
  }
}

if (failed) {
  console.error(`\n${failed} problema(s)`);
  process.exit(1);
}
console.log('✓ todo el JS es válido y compatible con la tablet');
