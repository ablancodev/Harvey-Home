# Harvey Home

Convierte una **tablet antigua** en el centro de casa: un dashboard familiar a pantalla completa (tiempo, fotos, calendario…) y **Harvey**, un asistente de voz que escucha, piensa con el LLM que elijas y responde hablando.

Pensado para una Alcatel Pixi 10" (Android 5/6, 1024×600) en modo kiosko, con un Mac como servidor. Funciona en cualquier tablet o navegador.

| Tema oscuro | Tema claro |
|---|---|
| ![Dashboard oscuro](docs/screenshots/dashboard.png) | ![Dashboard claro](docs/screenshots/dashboard-claro.png) |

| Asistente de voz | Fotos y agenda |
|---|---|
| ![Harvey respondiendo](docs/screenshots/asistente-respuesta.png) | ![Segunda página](docs/screenshots/fotos-y-agenda.png) |
| **Calendario: mes** | **Calendario: semana** |
| ![Vista mes](docs/screenshots/calendario-mes.png) | ![Vista semana](docs/screenshots/calendario-semana.png) |

## Qué hace

- **Dashboard por páginas** que se pasan deslizando: reloj tipo StandBy, tiempo, próximos días, galería de fotos y agenda. Vuelve solo a la primera página tras un rato sin tocarlo.
- **Asistente de voz**: tocas el widget (o deslizas desde arriba), hablas, y responde con voz. Cadena **STT → LLM → TTS** con proveedores intercambiables: whisper.cpp; Ollama, OpenAI, Gemini o Claude; voz de macOS o la de la tablet.
- **Calendario** de solo lectura a partir de calendarios iCal (Google Calendar, iCloud, ficheros `.ics`) con vistas de mes y semana.
- **Galería** a partir de una carpeta del Mac (también HEIC del iPhone), redimensionada para no ahogar a la tablet.
- **Home Assistant** opcional, a pantalla completa encima del dashboard.
- **Tema claro y oscuro**, con un interruptor bajo el reloj; la tablet recuerda la elección.
- **Ligero de verdad**: la web es HTML + CSS + JS sin build y sin frameworks, compatible con el Chrome de Android 5/6.

## Cómo funciona

```
┌──────────── Tablet (navegador en kiosko) ────────────┐
│  public/: dashboard de widgets + asistente de voz    │
└───────────┬─────────────────────────────┬────────────┘
            │ GET /api/w/<widget>         │ POST /api/voice (WAV 16 kHz)
┌───────────▼─────────────────────────────▼────────────┐
│  Hub (server/, Node) en el Mac                       │
│  · sirve la web y los datos de cada widget           │
│  · voz: STT → LLM → TTS → { texto, audio }           │
│  · publica Home Assistant por HTTPS (opcional)       │
└──────────────────────────────────────────────────────┘
```

La tablet solo habla con el hub: las claves de API, los calendarios y los dispositivos de casa se quedan en el Mac. Esto además evita problemas de CORS y de certificados raíz caducados en los Android antiguos.

## Puesta en marcha

### 1. Probarlo en 1 minuto

Requisitos: **Node ≥ 22.9**.

```bash
git clone <url-del-repo> harvey-home
cd harvey-home
npm install
cp .env.example .env
npm start
```

Abre http://localhost:8080. Con la configuración por defecto la voz funciona en modo *dummy* (oye siempre la misma frase y la repite): sirve para ver el circuito completo sin instalar nada más.

### 2. Voz de verdad

```bash
brew install whisper-cpp
```

Descarga un modelo de [whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp/tree/main) (`ggml-small.bin` va bien en español) y en `.env`:

```bash
STT_PROVIDER=whispercpp
WHISPER_MODEL=/ruta/a/ggml-small.bin
LLM_PROVIDER=gemini        # o ollama, openai, claude (ver "Voz")
```

Arranca whisper en otra terminal con `npm run whisper`.

### 3. HTTPS (para el micro desde la tablet)

El navegador solo deja usar el micro en HTTPS o en `localhost`. Se usa una autoridad certificadora local con [mkcert](https://github.com/FiloSottile/mkcert):

```bash
brew install mkcert
mkdir -p certs
mkcert -cert-file certs/hub.pem -key-file certs/hub-key.pem <IP-DEL-MAC> localhost 127.0.0.1
mkcert -CAROOT   # carpeta donde está rootCA.pem
```

La IP del Mac se ve con `ipconfig getifaddr en0`. En `.env`:

```bash
TLS_CERT=./certs/hub.pem
TLS_KEY=./certs/hub-key.pem
CA_CERT="/Users/<tu-usuario>/Library/Application Support/mkcert/rootCA.pem"
```

Con HTTPS el hub sirve la web en `https://<IP-DEL-MAC>:8443` y, en el puerto 8080, solo el certificado raíz (`/ca.crt`) y una redirección a HTTPS. Opcional: `mkcert -install` para que el navegador del Mac tampoco avise.

> Ponle **IP fija al Mac** en el router. Si cambia, repite el `mkcert -cert-file …` con la nueva (la CA y la tablet no cambian).
> La clave de la CA (`rootCA-key.pem`) no debe salir del Mac: quien la tenga puede falsificar certificados que la tablet aceptaría.

### 4. La tablet

1. **Certificado:** abre `http://<IP-DEL-MAC>:8080/ca.crt`, ponle un nombre ("Harvey") y uso "VPN y aplicaciones". Android pide tener PIN o patrón de bloqueo. En Android 5/6 las CA de usuario son de confianza para Chrome y el WebView.
2. Abre `https://<IP-DEL-MAC>:8443`: no debe avisar de nada. La primera vez que uses el micro, **Permitir**.
3. **Kiosko:** [Fully Kiosk Browser](https://www.fully-kiosk.com/) con esa URL como inicio (pantalla siempre encendida, sin barras). Fully usa el *Android System WebView*: actualízalo desde Play Store.

> **No uses Let's Encrypt** con tablets Android < 7.1: no confían en su raíz actual.

Alternativa sin certificados (solo Chrome, no Fully): en `chrome://flags/#unsafely-treat-insecure-origin-as-secure` activa el flag con `http://<IP-DEL-MAC>:8080` y reinicia Chrome.

### Día a día

```bash
npm run whisper   # terminal 1 (si usas whispercpp)
npm start         # terminal 2
```

Los cambios en `public/` se ven recargando la página; los de `server/` o `.env` necesitan reiniciar `npm start`.

## Configuración

Todo se configura en `.env`; [`.env.example`](.env.example) tiene cada variable comentada. La disposición de los widgets está en [`public/js/config.js`](public/js/config.js).

### Voz

Cada paso es un proveedor intercambiable (`server/voice/`):

| Paso | Proveedores |
|------|-------------|
| STT  | `dummy`, `whispercpp` |
| LLM  | `dummy`, `ollama`, `openai`, `gemini`, `claude` |
| TTS  | `say` (voz de macOS), `none` (habla la propia tablet con `speechSynthesis`) |

| LLM | Variables | Notas |
|-----|-----------|-------|
| `ollama` | `OLLAMA_MODEL`, `OLLAMA_URL` | Local y gratis. Los modelos de 1–3B responden lento y olvidan el contexto; uno de 7–8B va mucho mejor |
| `openai` | `OPENAI_API_KEY`, `OPENAI_MODEL` | Pon el nombre de un modelo de chat actual |
| `gemini` | `GEMINI_API_KEY`, `GEMINI_MODEL` | Tiene capa gratuita en Google AI Studio |
| `claude` | `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `CLAUDE_REASONING_EFFORT` | SDK oficial. `low` para respuestas rápidas |

Si falta una variable, el hub no arranca y dice cuál. Todos comparten la personalidad de Harvey (respuestas breves y sin formato, porque se leen en voz alta; se cambia con `ASSISTANT_PROMPT`) y una memoria de los últimos 6 turnos que se borra tras 5 minutos sin hablar.

La tablet graba WAV 16 kHz mono con Web Audio en lugar de `MediaRecorder`: funciona en navegadores viejos y es justo lo que espera whisper.

### Agenda y calendario

```bash
CALENDARS=Familia=https://calendar.google.com/calendar/ical/…/basic.ics;Cole=./calendarios/cole.ics
```

- **Google Calendar:** Configuración del calendario → *Integrar el calendario* → **Dirección secreta en formato iCal** (la que acaba en `.ics`, no el enlace para compartir). Es de solo lectura y no necesita iniciar sesión; trátala como una contraseña. Google refresca ese enlace cada varias horas, así que un evento nuevo tarda en aparecer.
- **Local:** cualquier fichero `.ics` (iCloud, Outlook, exportaciones…).
- Cada calendario toma un color; si uno falla, los demás siguen y el widget muestra un aviso.
- Al tocar la agenda se abre el **calendario completo** con vistas *Mes* y *Semana*: deslizar cambia de mes/semana, tocar un día abre su semana y tocar un evento muestra su ficha.

### Fotos

Mete fotos en `photos/` o apunta `PHOTOS_DIR` a otra carpeta (por ejemplo una sincronizada). Se recorren las subcarpetas, se barajan y pasan cada 15 s. El hub las reduce a 1280 px con `sips` (incluido en macOS; también lee HEIC) y las guarda en `.cache/photos`. Al tocar la galería se abre a pantalla completa.

### Home Assistant (opcional)

El widget *Casa* abre Home Assistant encima del dashboard; se cierra con el botón **Cerrar** o solo a los `autoCloseMinutes`. Al cerrar se descarga para liberar memoria.

- `HA_URL`: dónde escucha HA visto desde el Mac (p. ej. `http://127.0.0.1:8123`).
- Con HTTPS, el hub publica HA en `HA_PROXY_PORT` (8124) con el mismo certificado, WebSocket incluido: el navegador no deja meter una página HTTP dentro de una HTTPS.
- HA tiene que permitir mostrarse en un iframe (`use_x_frame_options: false`). Desde HA 2026.11 la configuración HTTP ya no se lee del `configuration.yaml`: está en `config/.storage/http` (campo `stable.use_x_frame_options`). Edítalo con HA parado.

## Desarrollo

### Añadir un widget

1. **Web:** `public/js/widgets/<nombre>.js`

   ```js
   Harvey.widget('nombre', {
     every: 60,                          // segundos entre update() (opcional)
     mount: function (ctx) { /* crea el DOM dentro de ctx.el */ },
     update: function (ctx) {            // puede devolver una Promise
       return Harvey.getJson('api/w/nombre').then(function (data) { /* … */ });
     }
   });
   ```

   Añade su `<script>` en `public/index.html` y su sitio en `public/js/config.js` (cada página es una rejilla de 4 columnas × 2 filas; `w`/`h` indican cuántas ocupa).

2. **Datos (si los necesita):** `server/widgets/<nombre>.js` exporta `{ ttl, fetch() }` (y opcionalmente `query(params)` y `asset(fichero)`), y se registra en `server/widgets/index.js`.

### Temas

Los colores que cambian entre temas son variables CSS (`:root` para oscuro, `:root[data-theme="light"]` para claro) en `public/css/styles.css`. Un widget nuevo que use `var(--text)`, `var(--glass)`, `var(--muted)`… funciona en los dos sin más. Desde JS: `Harvey.theme.get()`, `.set('light')`, `.toggle()`, y el evento `harvey:theme` en `document`.

### Comprobaciones

```bash
npm run check
```

Valida la sintaxis de todo el JS y que el de la web no use sintaxis que el Chrome de Android 5/6 no entiende (`?.`, `??`, módulos ES).

### API del hub

| Ruta | Qué hace |
|------|----------|
| `GET /api/health` | Estado y proveedores de voz activos |
| `GET /api/config` | Configuración que necesita la web |
| `POST /api/voice` | Audio WAV → `{ transcript, reply, audio, timings }` |
| `GET /api/w/<widget>[?params]` | Datos de un widget (`calendar?from=YYYY-MM-DD&to=YYYY-MM-DD`) |
| `GET /api/w/<widget>/<fichero>` | Ficheros de un widget (fotos) |

### Estructura

```
public/                 web de la tablet (sin build)
  css/styles.css
  fonts/                Nunito (licencia OFL, incluida)
  js/core/              registro de widgets, páginas y audio
  js/widgets/           un fichero por widget
  js/config.js          qué widgets se ven y dónde
server/                 hub Node
  index.js              servidor y rutas
  ha-proxy.js           publica Home Assistant por HTTPS
  voice/                STT, LLM y TTS intercambiables
  widgets/              datos de cada widget
scripts/
  whisper.js            lanza whisper-server con la config del .env
  check.js              npm run check
docs/screenshots/       capturas del README
```

No se suben a git: `.env`, `certs/`, `photos/`, `.cache/`, `node_modules/`.

## Problemas comunes

| Síntoma | Causa / solución |
|---------|------------------|
| `EADDRINUSE` al arrancar | Ya hay otro `npm start` corriendo: `lsof -nP -iTCP:8443 -sTCP:LISTEN` |
| `WHISPER_MODEL no apunta a un modelo existente` | Revisa la ruta en `.env` |
| `whisper.cpp respondió …` / `fetch failed` | No está corriendo `npm run whisper` |
| `LLM_PROVIDER=… necesita …` | Falta esa clave o modelo en `.env` |
| `… respondió 404` al hablar | El nombre del modelo (`*_MODEL`) no existe |
| "El micro necesita HTTPS" | Estás en `http://` desde la tablet: usa `https://…:8443` |
| La tablet avisa de certificado no seguro | Falta instalar `ca.crt`, o la IP del certificado no es la del Mac |
| Widgets con "sin datos" | La página no se abrió desde el hub, o el Mac no tiene Internet |
| Agenda con "esa URL es el enlace para compartir" | Usa la dirección secreta iCal, no el enlace de compartir |

## Créditos

- Tiempo: [Open-Meteo](https://open-meteo.com/).
- Calendarios: [node-ical](https://github.com/jens-maus/node-ical).
- Reconocimiento de voz: [whisper.cpp](https://github.com/ggerganov/whisper.cpp).
- Tipografía: [Nunito](https://github.com/googlefonts/nunito) (SIL Open Font License, ver `public/fonts/OFL.txt`).
- Fotos de las capturas: [Lorem Picsum](https://picsum.photos/).
