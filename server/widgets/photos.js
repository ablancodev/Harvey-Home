// Galería: fotos de una carpeta del Mac, redimensionadas para la tablet.
//
// PHOTOS_DIR (por defecto ./photos) se recorre con subcarpetas. Cada foto se reduce
// a 1280 px en JPEG con `sips` (incluido en macOS, también lee HEIC del iPhone)
// y se guarda en .cache/photos para no repetir el trabajo.
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const DIR = path.resolve(ROOT, process.env.PHOTOS_DIR || 'photos');
const CACHE = path.join(ROOT, '.cache', 'photos');
const MAX_SIZE = 1280;
const IMAGE = /\.(jpe?g|png|heic|heif|webp|gif|tiff?)$/i;

let index = new Map(); // id -> ruta original
const pending = new Map(); // id -> Promise de conversión en curso

async function walk(dir) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (IMAGE.test(entry.name)) files.push(full);
  }
  return files;
}

async function scan() {
  const files = await walk(DIR);
  const next = new Map();
  for (const file of files) {
    const { mtimeMs } = await fs.stat(file);
    // El id cambia si la foto se modifica, así la caché nunca sirve una versión vieja.
    const id = crypto.createHash('sha1').update(path.relative(DIR, file) + mtimeMs).digest('hex').slice(0, 16);
    next.set(id, file);
  }
  index = next;
  return [...next.keys()];
}

function resize(src, out) {
  return new Promise((resolve, reject) => {
    execFile('sips', ['-Z', String(MAX_SIZE), '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', src, '--out', out],
      (err) => (err ? reject(new Error(`No se pudo convertir ${path.basename(src)}`)) : resolve()));
  });
}

async function cached(id) {
  const out = path.join(CACHE, `${id}.jpg`);
  try {
    return await fs.readFile(out);
  } catch {
    // No está en caché: se convierte (una sola vez aunque lleguen varias peticiones).
  }
  if (!pending.has(id)) {
    pending.set(id, (async () => {
      await fs.mkdir(CACHE, { recursive: true });
      const tmp = `${out}.${process.pid}.tmp.jpg`;
      await resize(index.get(id), tmp);
      await fs.rename(tmp, out);
    })().finally(() => pending.delete(id)));
  }
  await pending.get(id);
  return fs.readFile(out);
}

module.exports = {
  ttl: 60,

  async fetch() {
    const ids = await scan();
    return { dir: path.relative(ROOT, DIR) || '.', photos: ids.map((id) => `api/w/photos/${id}.jpg`) };
  },

  // GET /api/w/photos/<id>.jpg
  async asset(file) {
    const id = file.replace(/\.jpg$/, '');
    if (!index.has(id)) await scan();
    if (!index.has(id)) return null;
    return { data: await cached(id), type: 'image/jpeg', immutable: true };
  },
};
