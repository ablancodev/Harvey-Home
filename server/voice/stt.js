// Proveedores de voz a texto.

const providers = {
  // Devuelve siempre la misma frase: útil para probar el circuito sin modelos.
  dummy: () => ({
    name: 'dummy',
    async transcribe() {
      return 'Hola Harvey, esto es una prueba';
    },
  }),

  // whisper.cpp en modo servidor (`npm run whisper`).
  whispercpp: () => {
    const url = process.env.WHISPER_URL || 'http://127.0.0.1:8178/inference';
    return {
      name: 'whispercpp',
      async transcribe(audio, contentType) {
        const form = new FormData();
        form.append('file', new Blob([audio], { type: contentType }), 'audio.wav');
        form.append('response_format', 'json');
        form.append('language', 'es');
        const res = await fetch(url, { method: 'POST', body: form });
        if (!res.ok) throw new Error(`whisper.cpp respondió ${res.status}`);
        const json = await res.json();
        return json.text || '';
      },
    };
  },
};

function create(name) {
  const factory = providers[name];
  if (!factory) throw new Error(`STT_PROVIDER desconocido: ${name}`);
  return factory();
}

module.exports = { create };
