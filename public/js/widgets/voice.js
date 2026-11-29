/*
 * Asistente de voz.
 *
 * El widget es solo la puerta de entrada: al tocarlo (o deslizar desde el borde
 * superior) se abre el asistente a pantalla completa y empieza a grabar.
 *   escuchando --toque--> pensando --> hablando --> se cierra solo
 * Un toque mientras habla lo corta; un toque fuera de grabación cierra.
 */
(function () {
  var MAX_SECONDS = 30;
  var MIN_SECONDS = 0.4;
  var CLOSE_AFTER_MS = 5000;
  var SWIPE_EDGE_PX = 40;
  var SWIPE_DISTANCE_PX = 70;

  var LABELS = {
    listening: 'Te escucho · toca para enviar',
    thinking: 'Pensando…',
    speaking: 'Toca para cortar',
    done: 'Toca para cerrar'
  };

  function orb(className) {
    var el = Harvey.h('div', 'orb ' + className);
    el.innerHTML = '<span></span><span></span><span></span>';
    return el;
  }

  // ---------- Pantalla completa (una sola instancia) ----------

  var ui = null;
  var widgetCtx = null;

  function buildOverlay() {
    var h = Harvey.h;
    ui = {};
    ui.root = h('div', 'assistant');
    ui.root.appendChild(h('div', 'assistant__scrim'));
    ui.root.appendChild(h('div', 'assistant__edge'));

    var wrap = h('div', 'assistant__orb-wrap');
    ui.orb = orb('assistant__orb');
    wrap.appendChild(ui.orb);
    ui.root.appendChild(wrap);

    ui.status = h('div', 'assistant__status');
    ui.heard = h('p', 'assistant__heard');
    ui.reply = h('p', 'assistant__reply');
    ui.root.appendChild(ui.status);
    ui.root.appendChild(ui.heard);
    ui.root.appendChild(ui.reply);

    ui.root.addEventListener('click', onOverlayTap);
    document.body.appendChild(ui.root);

    // Deslizar hacia abajo desde el borde superior abre el asistente.
    var startY = null;
    document.addEventListener('touchstart', function (e) {
      startY = e.touches[0].clientY <= SWIPE_EDGE_PX ? e.touches[0].clientY : null;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (startY !== null && e.touches[0].clientY - startY > SWIPE_DISTANCE_PX) {
        startY = null;
        open();
      }
    }, { passive: true });
  }

  function setState(state, detail) {
    ui.state = state;
    ui.root.setAttribute('data-state', state);
    ui.status.textContent = detail || LABELS[state] || '';
    if (state !== 'listening') ui.orb.style.transform = '';
  }

  function open() {
    if (ui.root.classList.contains('is-open')) return;
    clearTimeout(ui.closeTimer);
    ui.heard.textContent = '';
    ui.reply.textContent = '';
    ui.reply.classList.remove('is-visible');
    ui.root.classList.add('is-open');
    startListening();
  }

  function close() {
    clearTimeout(ui.closeTimer);
    clearTimeout(ui.maxTimer);
    if (ui.state === 'listening') Harvey.audio.stop();
    Harvey.audio.stopPlayback();
    ui.state = 'closed';
    ui.root.classList.remove('is-open');
  }

  function onOverlayTap() {
    switch (ui.state) {
      case 'listening':
        send();
        break;
      case 'thinking':
        break;
      default:
        close();
    }
  }

  function startListening() {
    setState('listening');
    Harvey.audio.start(function (level) {
      ui.orb.style.transform = 'scale(' + (1 + level * 0.5).toFixed(3) + ')';
    }).then(function () {
      ui.maxTimer = setTimeout(send, MAX_SECONDS * 1000);
    }, function (err) {
      setState('error', err.message);
    });
  }

  function send() {
    clearTimeout(ui.maxTimer);
    var rec = Harvey.audio.stop();
    if (!rec || rec.seconds < MIN_SECONDS) {
      close();
      return;
    }
    setState('thinking');

    fetch('api/voice', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: rec.blob })
      .then(function (res) {
        return res.json().then(function (json) {
          if (!res.ok) throw new Error(json.error || 'HTTP ' + res.status);
          return json;
        });
      })
      .then(function (data) {
        if (ui.state !== 'thinking') return; // cerrado mientras pensaba
        ui.heard.textContent = data.transcript ? '«' + data.transcript + '»' : '';
        ui.reply.textContent = data.reply;
        ui.reply.classList.add('is-visible');
        if (widgetCtx) widgetCtx.state.last.textContent = data.reply;
        setState('speaking');
        return (data.audio ? Harvey.audio.play(data.audio) : Harvey.audio.speak(data.reply)).then(function () {
          if (ui.state !== 'speaking') return;
          setState('done');
          ui.closeTimer = setTimeout(close, CLOSE_AFTER_MS);
        });
      })
      .catch(function (err) {
        console.error('[voice]', err);
        setState('error', err.message);
      });
  }

  // ---------- Widget ----------

  Harvey.widget('voice', {
    mount: function (ctx) {
      if (!ui) buildOverlay();
      widgetCtx = ctx;
      ctx.el.appendChild(Harvey.h('div', 'widget__label', ctx.options.name || 'Harvey'));
      ctx.el.appendChild(orb('voice__orb'));
      ctx.el.appendChild(Harvey.h('div', 'voice__hint', 'Toca para hablar'));
      ctx.state.last = Harvey.h('div', 'voice__last', 'o desliza desde arriba');
      ctx.el.appendChild(ctx.state.last);
      ctx.el.addEventListener('click', open);
    }
  });
})();
