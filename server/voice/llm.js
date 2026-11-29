// Proveedores de "cerebro". Cada uno recibe el texto transcrito y devuelve la respuesta en texto.
// Se elige con LLM_PROVIDER en .env: dummy | ollama | openai | gemini | claude.
//
// Todos comparten el mismo prompt de sistema y una memoria corta de conversación:
// se recuerdan los últimos turnos y se olvida todo tras unos minutos sin hablar.

const SYSTEM_PROMPT = process.env.ASSISTANT_PROMPT || [
  'Eres Harvey, el asistente de voz de una casa.',
  'Respondes en español de España, de forma breve y natural, como en una conversación.',
  'Tu respuesta se va a leer en voz alta: nada de markdown, listas, emojis ni URLs.',
  'Si no sabes algo o no puedes hacerlo, dilo en una frase.',
].join(' ');

const MAX_TURNS = 6;                    // pares pregunta/respuesta que se recuerdan
const FORGET_AFTER_MS = 5 * 60 * 1000;  // silencio tras el que se empieza de cero
const TIMEOUT_MS = 30 * 1000;

function memory() {
  let turns = [];
  let lastAt = 0;
  return {
    // Historial como [{ role: 'user' | 'assistant', content }], incluida la pregunta nueva.
    with(text) {
      if (Date.now() - lastAt > FORGET_AFTER_MS) turns = [];
      return turns.concat({ role: 'user', content: text });
    },
    save(text, answer) {
      turns.push({ role: 'user', content: text }, { role: 'assistant', content: answer });
      turns = turns.slice(-MAX_TURNS * 2);
      lastAt = Date.now();
    },
  };
}

function requireEnv(name, provider) {
  const value = process.env[name];
  if (!value) throw new Error(`LLM_PROVIDER=${provider} necesita ${name} en .env`);
  return value;
}

async function postJson(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (json.error && (json.error.message || json.error)) || res.statusText;
    throw new Error(`${new URL(url).host} respondió ${res.status}: ${detail}`);
  }
  return json;
}

// Envuelve un proveedor con la memoria compartida.
function withMemory(name, ask) {
  const mem = memory();
  return {
    name,
    async reply(text) {
      const answer = (await ask(mem.with(text))).trim();
      mem.save(text, answer);
      return answer;
    },
  };
}

const providers = {
  dummy: () => ({
    name: 'dummy',
    async reply(text) {
      return `Me has dicho: «${text}». Todavía no tengo cerebro, pero te he oído perfectamente.`;
    },
  }),

  // Local, sin clave. https://ollama.com
  ollama: () => {
    const url = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434') + '/api/chat';
    const model = requireEnv('OLLAMA_MODEL', 'ollama');
    return withMemory(`ollama (${model})`, async (history) => {
      const json = await postJson(url, {}, {
        model,
        stream: false,
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...history],
      });
      return json.message.content;
    });
  },

  openai: () => {
    const key = requireEnv('OPENAI_API_KEY', 'openai');
    const model = requireEnv('OPENAI_MODEL', 'openai');
    return withMemory(`openai (${model})`, async (history) => {
      const json = await postJson('https://api.openai.com/v1/chat/completions',
        { Authorization: `Bearer ${key}` },
        { model, messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...history] });
      return json.choices[0].message.content;
    });
  },

  gemini: () => {
    const key = requireEnv('GEMINI_API_KEY', 'gemini');
    const model = requireEnv('GEMINI_MODEL', 'gemini');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    return withMemory(`gemini (${model})`, async (history) => {
      const json = await postJson(url, { 'x-goog-api-key': key }, {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: history.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
      });
      const candidate = json.candidates && json.candidates[0];
      if (!candidate || !candidate.content) throw new Error('Gemini no ha devuelto respuesta');
      return candidate.content.parts.map((p) => p.text || '').join('');
    });
  },

  // SDK oficial de Anthropic (npm install). Se carga solo si se elige este proveedor.
  claude: () => {
    requireEnv('ANTHROPIC_API_KEY', 'claude');
    const { Anthropic } = require('@anthropic-ai/sdk');
    const client = new Anthropic({ timeout: TIMEOUT_MS });
    const model = process.env.CLAUDE_MODEL || 'claude-opus-5';
    // Haiku 4.5 no admite `effort`; el fallback del servidor es de Opus 5 / Fable.
    const supportsEffort = !model.startsWith('claude-haiku');
    const supportsFallback = /^claude-(opus-5|fable-5)/.test(model);

    return withMemory(`claude (${model})`, async (history) => {
      const params = { model, max_tokens: 4096, system: SYSTEM_PROMPT, messages: history };
      // Respuestas cortas de voz: poco razonamiento = menos espera.
      if (supportsEffort) params.output_config = { effort: process.env.CLAUDE_REASONING_EFFORT || 'low' };

      const response = supportsFallback
        // Si el modelo declina por política, la API reintenta con otro modelo en la misma llamada.
        ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : await client.messages.create(params);
      if (response.stop_reason === 'refusal') return 'Prefiero no responder a eso.';
      return response.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('');
    });
  },
};

function create(name) {
  const factory = providers[name];
  if (!factory) throw new Error(`LLM_PROVIDER desconocido: ${name} (opciones: ${Object.keys(providers).join(', ')})`);
  return factory();
}

module.exports = { create };
