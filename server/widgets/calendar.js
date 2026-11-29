// Próximos eventos de uno o varios calendarios iCal (.ics).
//
// CALENDARS="Familia=https://calendar.google.com/…/basic.ics;Casa=./calendarios/casa.ics"
// Cada entrada es Nombre=URL o ruta a fichero. En Google Calendar la URL es la
// "Dirección secreta en formato iCal" (Configuración del calendario → Integrar).
const path = require('node:path');
const ical = require('node-ical');

const DAYS_AHEAD = 14;
const MAX_EVENTS = 40;
const MAX_RANGE_DAYS = 62;
const MAX_RANGE_EVENTS = 800;
const COLORS = ['#64d2ff', '#ff9f0a', '#30d158', '#ff5fa2', '#7d7aff', '#ffd60a'];
const ROOT = path.join(__dirname, '..', '..');

function sources() {
  return (process.env.CALENDARS || '')
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry, i) => {
      const eq = entry.indexOf('=');
      if (eq < 1) throw new Error(`CALENDARS mal formado: "${entry}" (usa Nombre=URL)`);
      return {
        name: entry.slice(0, eq).trim(),
        src: entry.slice(eq + 1).trim().replace(/^webcal:\/\//i, 'https://'),
        color: COLORS[i % COLORS.length],
      };
    });
}

async function load(src) {
  if (!/^https?:\/\//i.test(src)) return ical.async.parseFile(path.resolve(ROOT, src));

  if (/calendar\.google\.com\/calendar\/(u\/\d+\/?)?(r|embed)?\??.*\bcid=/.test(src)) {
    throw new Error('esa URL es el enlace para compartir, no la dirección iCal (acaba en .ics)');
  }
  const res = await fetch(src, { signal: AbortSignal.timeout(15000), redirect: 'follow' });
  if (!res.ok) throw new Error(`el servidor respondió ${res.status}`);
  const text = await res.text();
  // Una página de login o un HTML no es un calendario: mejor avisar que mostrar "nada".
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('la URL no devuelve un calendario iCal (¿es la dirección secreta .ics?)');
  return ical.async.parseICS(text);
}

// Día (YYYY-MM-DD) de un evento de día completo, en la zona horaria del propio calendario.
function dayOf(date) {
  const opts = { year: 'numeric', month: '2-digit', day: '2-digit' };
  try {
    return new Intl.DateTimeFormat('en-CA', { ...opts, timeZone: date.tz || undefined }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-CA', opts).format(date);
  }
}

function expand(parsed, source, from, to) {
  const out = [];
  for (const item of Object.values(parsed)) {
    if (!item || item.type !== 'VEVENT') continue;
    const instances = ical.expandRecurringEvent(item, { from, to, expandOngoing: true });
    for (const ev of instances) {
      out.push({
        title: (ev.summary && (ev.summary.val || ev.summary)) || '(sin título)',
        calendar: source.name,
        color: source.color,
        allDay: Boolean(ev.isFullDay),
        // Día completo: fecha sin hora (fin exclusivo). Con hora: instante ISO.
        start: ev.isFullDay ? dayOf(ev.start) : ev.start.toISOString(),
        end: ev.end ? (ev.isFullDay ? dayOf(ev.end) : ev.end.toISOString()) : null,
      });
    }
  }
  return out;
}

// Los calendarios descargados se guardan un rato: la vista de mes/semana pide
// muchos rangos distintos y no hay que bajarlos para cada uno.
const SOURCE_TTL_MS = 10 * 60 * 1000;
let sourceCache = { at: 0, key: '', data: null };

async function loadSources() {
  const list = sources();
  const key = JSON.stringify(list);
  if (sourceCache.data && sourceCache.key === key && Date.now() - sourceCache.at < SOURCE_TTL_MS) {
    return sourceCache.data;
  }
  // Un calendario que falla no tumba a los demás.
  const results = await Promise.allSettled(list.map((s) => load(s.src)));
  const data = list.map((source, i) => ({
    source,
    parsed: results[i].status === 'fulfilled' ? results[i].value : null,
    error: results[i].status === 'rejected' ? `${source.name}: ${results[i].reason.message}` : null,
  }));
  sourceCache = { at: Date.now(), key, data };
  return data;
}

async function range(from, to, max) {
  const data = await loadSources();
  const events = [];
  const errors = [];
  for (const { source, parsed, error } of data) {
    if (error) errors.push(error);
    else events.push(...expand(parsed, source, from, to));
  }
  // Por día local; dentro del día, los de día completo primero.
  const sortKey = (e) => (e.allDay ? `${e.start} 0` : `${dayOf(new Date(e.start))} 1 ${e.start}`);
  events.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0));
  return { configured: data.length > 0, events: events.slice(0, max), errors };
}

function parseDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!m) throw Object.assign(new Error('Fecha inválida (usa YYYY-MM-DD)'), { status: 400 });
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

module.exports = {
  ttl: 60,

  // Widget: próximos días.
  async fetch() {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date(from.getTime() + DAYS_AHEAD * 24 * 3600 * 1000);
    return range(from, to, MAX_EVENTS);
  },

  // Vista de mes/semana: GET /api/w/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD (to exclusivo).
  async query({ from, to }) {
    const start = parseDay(from);
    const end = parseDay(to);
    if (end <= start || end - start > MAX_RANGE_DAYS * 24 * 3600 * 1000) {
      throw Object.assign(new Error(`Rango inválido (máximo ${MAX_RANGE_DAYS} días)`), { status: 400 });
    }
    return range(start, end, MAX_RANGE_EVENTS);
  },
};
