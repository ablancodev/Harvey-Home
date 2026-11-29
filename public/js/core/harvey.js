/*
 * Núcleo del dashboard: registro de widgets y montaje en la rejilla.
 *
 * Contrato de un widget:
 *
 *   Harvey.widget('nombre', {
 *     every: 60,                       // segundos entre update() (opcional)
 *     mount: function (ctx) { ... },   // construye el DOM una vez
 *     update: function (ctx) { ... }   // refresca datos; puede devolver una Promise
 *   });
 *
 * ctx = { el, options, state } — `state` es un objeto libre para guardar referencias.
 *
 * JS compatible con Chrome antiguo (Android 5/6): sin ?. ni ??.
 */
var Harvey = (function () {
  'use strict';

  var registry = {};

  function widget(type, def) {
    registry[type] = def;
  }

  function getJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  function h(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function runUpdate(def, ctx) {
    var result;
    try {
      result = def.update(ctx);
    } catch (err) {
      result = Promise.reject(err);
    }
    Promise.resolve(result).then(
      function () { ctx.el.classList.remove('widget--error'); },
      function (err) {
        console.error('[widget ' + ctx.type + ']', err);
        ctx.el.classList.add('widget--error');
      }
    );
  }

  function mountGrid(grid, items) {
    items.forEach(function (item) {
      var def = registry[item.type];
      if (!def) {
        console.warn('Widget desconocido: ' + item.type);
        return;
      }

      var el = h('section', 'widget widget--' + item.type);
      el.style.gridColumn = 'span ' + (item.w || 1);
      el.style.gridRow = 'span ' + (item.h || 1);
      grid.appendChild(el);

      var ctx = { type: item.type, el: el, options: item.options || {}, state: {} };
      if (def.mount) def.mount(ctx);

      if (def.update) {
        runUpdate(def, ctx);
        var every = item.every || def.every;
        if (every) setInterval(function () { runUpdate(def, ctx); }, every * 1000);
      }
    });
  }

  // Páginas que se pasan deslizando en horizontal, con puntos indicadores.
  // Tras un rato sin tocar la pantalla se vuelve a la primera.
  var IDLE_RETURN_MS = 3 * 60 * 1000;

  function setupPaging(root, count) {
    var dots = h('div', 'dots');
    for (var i = 0; i < count; i++) dots.appendChild(h('span', 'dot'));
    document.body.appendChild(dots);

    function current() {
      return Math.round(root.scrollLeft / root.clientWidth);
    }

    function paint() {
      var index = current();
      for (var i = 0; i < dots.children.length; i++) {
        dots.children[i].classList.toggle('is-active', i === index);
      }
    }

    var idleTimer = null;
    function resetIdle() {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(function () {
        if (current() > 0) root.scrollTo({ left: 0, behavior: 'smooth' });
      }, IDLE_RETURN_MS);
    }

    root.addEventListener('scroll', paint, { passive: true });
    document.addEventListener('touchstart', resetIdle, { passive: true });
    document.addEventListener('mousedown', resetIdle);
    paint();
    resetIdle();
  }

  // layout: lista de widgets (una página) o lista de páginas.
  function mount(root, layout) {
    var pages = Array.isArray(layout[0]) ? layout : [layout];
    root.classList.add('pages');
    pages.forEach(function (items) {
      var grid = h('section', 'grid page');
      root.appendChild(grid);
      mountGrid(grid, items);
    });
    if (pages.length > 1) setupPaging(root, pages.length);
  }

  // ---------- Tema claro / oscuro ----------
  //
  // Se guarda en la propia tablet (localStorage). index.html lo aplica en <head>
  // antes de pintar, para que no haya un destello del tema contrario al cargar.
  var THEME_KEY = 'harvey-theme';
  var THEME_COLORS = { dark: '#000000', light: '#eceef3' };

  var theme = {
    get: function () {
      return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    },

    set: function (name) {
      document.documentElement.setAttribute('data-theme', name);
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', THEME_COLORS[name]);
      try { localStorage.setItem(THEME_KEY, name); } catch (e) { /* sin almacenamiento */ }
      document.dispatchEvent(new CustomEvent('harvey:theme', { detail: name }));
    },

    toggle: function () {
      theme.set(theme.get() === 'light' ? 'dark' : 'light');
    },

    // Interruptor ☀︎/☾ listo para colocar en cualquier widget.
    switchEl: function () {
      var el = h('button', 'theme-switch');
      el.type = 'button';
      el.setAttribute('aria-label', 'Cambiar entre tema claro y oscuro');
      el.innerHTML =
        '<span class="theme-switch__opt" data-theme-opt="light"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/>'
        + '<path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg></span>'
        + '<span class="theme-switch__opt" data-theme-opt="dark"><svg viewBox="0 0 24 24">'
        + '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg></span>';
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        theme.toggle();
      });
      return el;
    }
  };

  return { widget: widget, mount: mount, getJson: getJson, h: h, theme: theme };
})();
