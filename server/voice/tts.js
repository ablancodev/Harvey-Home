// Proveedores de texto a voz. Devuelven { data: Buffer, type } o null.
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const providers = {
  // null => la tablet usa speechSynthesis del navegador.
  none: () => ({
    name: 'none',
    async synthesize() {
      return null;
    },
  }),

  // Voz del sistema de macOS. WAV PCM para que lo decodifique cualquier navegador.
  say: () => {
    const voice = process.env.SAY_VOICE || 'Mónica';
    return {
      name: `say (${voice})`,
      async synthesize(text) {
        const file = path.join(os.tmpdir(), `harvey-tts-${process.pid}-${Date.now()}.wav`);
        await new Promise((resolve, reject) => {
          execFile('say', ['-v', voice, '-o', file, '--data-format=LEI16@22050', text], (err) =>
            err ? reject(err) : resolve()
          );
        });
        try {
          return { data: await fs.readFile(file), type: 'audio/wav' };
        } finally {
          fs.unlink(file).catch(() => {});
        }
      },
    };
  },
};

function create(name) {
  const factory = providers[name];
  if (!factory) throw new Error(`TTS_PROVIDER desconocido: ${name}`);
  return factory();
}

module.exports = { create };
