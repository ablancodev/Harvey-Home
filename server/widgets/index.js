// Registro de proveedores de datos para widgets: GET /api/w/<nombre>.
// Pasar los datos por el hub (y no llamar a APIs externas desde la tablet) evita CORS,
// esconde claves y esquiva los certificados raíz caducados de los Android antiguos.
const providers = {
  weather: require('./weather'),
  calendar: require('./calendar'),
  photos: require('./photos'),
};

const cache = new Map();

async function get(name, params) {
  const provider = providers[name];
  if (!provider) return undefined;

  // Consultas con parámetros (p. ej. un rango del calendario): el proveedor cachea lo suyo.
  if (params && Object.keys(params).length && provider.query) return provider.query(params);

  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < provider.ttl * 1000) return hit.data;

  const data = await provider.fetch();
  cache.set(name, { at: Date.now(), data });
  return data;
}

// Ficheros que expone un widget (p. ej. las fotos): GET /api/w/<nombre>/<fichero>.
async function asset(name, file) {
  const provider = providers[name];
  if (!provider || !provider.asset) return null;
  return provider.asset(file);
}

function list() {
  return Object.keys(providers);
}

module.exports = { get, asset, list };
