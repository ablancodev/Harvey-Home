/*
 * Grabación y reproducción de audio.
 *
 * Graba PCM con Web Audio (ScriptProcessorNode) y lo empaqueta como WAV 16 kHz mono:
 * funciona en navegadores antiguos donde MediaRecorder no existe o no da formatos útiles,
 * y es justo lo que espera whisper.
 *
 * El mismo AudioContext (creado en el primer toque) sirve para reproducir la respuesta,
 * así el navegador no bloquea el autoplay.
 */
Harvey.audio = (function () {
  'use strict';

  var TARGET_RATE = 16000;

  var ctx = null;
  var stream = null;
  var source = null;
  var processor = null;
  var chunks = [];
  var playing = null;

  function context() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('Este navegador no soporta Web Audio');
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function getMic() {
    var constraints = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      return navigator.mediaDevices.getUserMedia(constraints);
    }
    var legacy = navigator.getUserMedia || navigator.webkitGetUserMedia;
    if (legacy) {
      return new Promise(function (resolve, reject) {
        legacy.call(navigator, { audio: true }, resolve, reject);
      });
    }
    var msg = window.isSecureContext === false
      ? 'El micro necesita HTTPS (o la excepción en chrome://flags). Mira el README.'
      : 'Este navegador no da acceso al micro';
    return Promise.reject(new Error(msg));
  }

  // Pide el micro una vez y deja el stream abierto: arrancar a grabar es instantáneo
  // y no vuelve a salir el diálogo de permisos.
  function ensureSource() {
    if (source) return Promise.resolve(source);
    return getMic().then(function (s) {
      stream = s;
      source = context().createMediaStreamSource(stream);
      return source;
    });
  }

  function start(onLevel) {
    var ac = context();
    return ensureSource().then(function (src) {
      chunks = [];
      processor = ac.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = function (e) {
        var input = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input));
        if (onLevel) {
          var sum = 0;
          for (var i = 0; i < input.length; i += 16) sum += input[i] * input[i];
          onLevel(Math.min(1, Math.sqrt(sum / (input.length / 16)) * 4));
        }
      };
      src.connect(processor);
      // Chrome solo dispara onaudioprocess si el nodo está conectado a la salida.
      processor.connect(ac.destination);
    });
  }

  function stop() {
    if (!processor) return null;
    source.disconnect(processor);
    processor.disconnect();
    processor.onaudioprocess = null;
    processor = null;

    var length = 0;
    chunks.forEach(function (c) { length += c.length; });
    var merged = new Float32Array(length);
    var offset = 0;
    chunks.forEach(function (c) { merged.set(c, offset); offset += c.length; });
    chunks = [];

    var samples = downsample(merged, ctx.sampleRate, TARGET_RATE);
    return { blob: encodeWav(samples, TARGET_RATE), seconds: samples.length / TARGET_RATE };
  }

  function downsample(buffer, fromRate, toRate) {
    if (fromRate === toRate) return buffer;
    var ratio = fromRate / toRate;
    var out = new Float32Array(Math.floor(buffer.length / ratio));
    for (var i = 0; i < out.length; i++) {
      var startIdx = Math.floor(i * ratio);
      var endIdx = Math.min(buffer.length, Math.floor((i + 1) * ratio));
      var sum = 0;
      for (var j = startIdx; j < endIdx; j++) sum += buffer[j];
      out[i] = sum / (endIdx - startIdx || 1);
    }
    return out;
  }

  function encodeWav(samples, rate) {
    var buffer = new ArrayBuffer(44 + samples.length * 2);
    var view = new DataView(buffer);

    function writeString(pos, str) {
      for (var i = 0; i < str.length; i++) view.setUint8(pos + i, str.charCodeAt(i));
    }

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);       // tamaño del bloque fmt
    view.setUint16(20, 1, true);        // PCM
    view.setUint16(22, 1, true);        // mono
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true); // byte rate
    view.setUint16(32, 2, true);        // block align
    view.setUint16(34, 16, true);       // bits por muestra
    writeString(36, 'data');
    view.setUint32(40, samples.length * 2, true);

    for (var i = 0, pos = 44; i < samples.length; i++, pos += 2) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([view], { type: 'audio/wav' });
  }

  function base64ToArrayBuffer(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  // Reproduce audio en base64. Resuelve al terminar (o al cortarlo con stopPlayback).
  function play(b64) {
    var ac = context();
    return new Promise(function (resolve, reject) {
      // Forma con callbacks: la de Promise no existe en navegadores antiguos.
      ac.decodeAudioData(base64ToArrayBuffer(b64), function (decoded) {
        var node = ac.createBufferSource();
        node.buffer = decoded;
        node.connect(ac.destination);
        node.onended = function () { playing = null; resolve(); };
        playing = node;
        node.start(0);
      }, function () {
        reject(new Error('No se pudo decodificar el audio de respuesta'));
      });
    });
  }

  // Alternativa cuando el hub no devuelve audio: la voz del propio sistema.
  function speak(text) {
    return new Promise(function (resolve) {
      if (!window.speechSynthesis) { resolve(); return; }
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'es-ES';
      u.onend = resolve;
      u.onerror = resolve;
      speechSynthesis.speak(u);
    });
  }

  function stopPlayback() {
    if (playing) {
      try { playing.stop(); } catch (e) { /* ya parado */ }
      playing = null;
    }
    if (window.speechSynthesis) speechSynthesis.cancel();
  }

  return { start: start, stop: stop, play: play, speak: speak, stopPlayback: stopPlayback };
})();
