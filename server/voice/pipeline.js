// Cadena de voz: audio -> STT -> LLM -> TTS.
// Cada paso es un proveedor intercambiable elegido por variable de entorno.
const stt = require('./stt');
const llm = require('./llm');
const tts = require('./tts');

const sttProvider = stt.create(process.env.STT_PROVIDER || 'dummy');
const llmProvider = llm.create(process.env.LLM_PROVIDER || 'dummy');
const ttsProvider = tts.create(process.env.TTS_PROVIDER || (process.platform === 'darwin' ? 'say' : 'none'));

function describe() {
  return { stt: sttProvider.name, llm: llmProvider.name, tts: ttsProvider.name };
}

async function run(audio, contentType) {
  const t0 = Date.now();
  const transcript = (await sttProvider.transcribe(audio, contentType)).trim();
  const t1 = Date.now();

  const reply = transcript
    ? await llmProvider.reply(transcript)
    : 'No te he entendido, ¿puedes repetirlo?';
  const t2 = Date.now();

  const speech = await ttsProvider.synthesize(reply);
  const t3 = Date.now();

  return {
    transcript,
    reply,
    // Sin audio, la tablet lee la respuesta con su propia síntesis de voz.
    audio: speech ? speech.data.toString('base64') : null,
    audioType: speech ? speech.type : null,
    timings: { stt: t1 - t0, llm: t2 - t1, tts: t3 - t2 },
  };
}

module.exports = { run, describe };
