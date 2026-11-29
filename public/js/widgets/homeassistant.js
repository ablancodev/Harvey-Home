/*
 * Widget "Casa": abre Home Assistant a pantalla completa encima del dashboard.
 *
 * Mientras HA está abierto, los toques los recibe el iframe, así que el cierre
 * es un botón propio flotando por encima (y un cierre automático por si se olvida).
 * Al cerrar se descarga el iframe para liberar memoria en la tablet.
 *
 * options: { label, path ('/' por defecto, p. ej. '/lovelace/casa'), autoCloseMinutes (10; 0 = nunca) }
 */
(function () {
  var HOUSE = '<svg viewBox="0 0 48 48" aria-hidden="true">'
    + '<path d="M8 22L24 9l16 13v17a2 2 0 0 1-2 2H28V30h-8v11H10a2 2 0 0 1-2-2z" fill="none" stroke="#64d2ff" stroke-width="3.2" stroke-linejoin="round"/>'
    + '<circle cx="34" cy="14" r="3" fill="#ffd60a"/></svg>';

  var configPromise = null;
  var panel = null;

  function haBaseUrl() {
    if (!configPromise) configPromise = Harvey.getJson('api/config');
    return configPromise.then(function (cfg) {
      var ha = cfg.homeAssistant;
      if (!ha) throw new Error('Falta HA_URL en el .env del hub');
      return ha.protocol + '://' + location.hostname + ':' + ha.port;
    });
  }

  function buildPanel() {
    var h = Harvey.h;
    panel = { root: h('div', 'panel') };
    panel.loading = h('div', 'panel__loading', 'Abriendo Home Assistant…');
    panel.close = h('button', 'panel__close');
    panel.close.type = 'button';
    panel.close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Cerrar</span>';
    panel.close.addEventListener('click', close);
    panel.root.appendChild(panel.loading);
    panel.root.appendChild(panel.close);
    document.body.appendChild(panel.root);
  }

  function open(ctx) {
    if (!panel) buildPanel();
    if (panel.root.classList.contains('is-open')) return;

    haBaseUrl().then(function (base) {
      clearTimeout(panel.unloadTimer);
      if (panel.frame) panel.root.removeChild(panel.frame);

      panel.loading.textContent = 'Abriendo Home Assistant…';
      panel.loading.style.display = '';
      panel.frame = Harvey.h('iframe', 'panel__frame');
      panel.frame.setAttribute('allow', 'microphone; camera; fullscreen');
      panel.frame.onload = function () { panel.loading.style.display = 'none'; };
      panel.frame.src = base + (ctx.options.path || '/');
      panel.root.insertBefore(panel.frame, panel.close);
      panel.root.classList.add('is-open');

      var minutes = ctx.options.autoCloseMinutes == null ? 10 : ctx.options.autoCloseMinutes;
      clearTimeout(panel.autoClose);
      if (minutes > 0) panel.autoClose = setTimeout(close, minutes * 60 * 1000);
    }, function (err) {
      ctx.state.hint.textContent = err.message;
      ctx.el.classList.add('widget--error');
    });
  }

  function close() {
    clearTimeout(panel.autoClose);
    panel.root.classList.remove('is-open');
    // Tras la animación de salida, fuera el iframe: HA consume mucha memoria.
    panel.unloadTimer = setTimeout(function () {
      if (panel.frame) {
        panel.root.removeChild(panel.frame);
        panel.frame = null;
      }
    }, 450);
  }

  Harvey.widget('homeassistant', {
    mount: function (ctx) {
      var h = Harvey.h;
      ctx.el.appendChild(h('div', 'widget__label', ctx.options.label || 'Casa'));
      var icon = h('div', 'icon ha__icon');
      icon.innerHTML = HOUSE;
      ctx.el.appendChild(icon);
      ctx.el.appendChild(h('div', 'ha__title', 'Home Assistant'));
      ctx.state.hint = h('div', 'ha__hint', 'Luces, sensores y dispositivos');
      ctx.el.appendChild(ctx.state.hint);
      ctx.el.addEventListener('click', function () { open(ctx); });
    }
  });
})();
