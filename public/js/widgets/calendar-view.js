/*
 * Calendario a pantalla completa (solo lectura) con vistas de Mes y Semana.
 * Se abre desde el widget Agenda: Harvey.calendarView.open().
 *
 * Mes: tocar un día abre su semana. Deslizar a izquierda/derecha cambia de mes o semana.
 * Se cierra con ✕ o solo tras unos minutos sin tocarlo.
 */
Harvey.calendarView = (function () {
  'use strict';

  var HOUR_PX = 46;
  var IDLE_CLOSE_MS = 5 * 60 * 1000;
  var SWIPE_PX = 70;
  var MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var WEEKDAYS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

  var ui = null;
  var view = { mode: 'month', anchor: new Date() };
  var cache = {};
  var renderToken = 0;
  var h = Harvey.h;

  // ---------- Fechas (siempre en hora local) ----------

  function pad(n) { return String(n).padStart(2, '0'); }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fromKey(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function startOfWeek(d) { return addDays(d, -((d.getDay() + 6) % 7)); }
  function hhmm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function withAlpha(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // ---------- Datos ----------

  function fetchRange(from, to) {
    var k = dayKey(from) + '_' + dayKey(to);
    if (!cache[k]) {
      cache[k] = Harvey.getJson('api/w/calendar?from=' + dayKey(from) + '&to=' + dayKey(to))
        .catch(function (err) { delete cache[k]; throw err; });
    }
    return cache[k];
  }

  // Eventos que tocan un día (incluye los de varios días y los que cruzan medianoche).
  function eventsOn(events, day) {
    var k = dayKey(day);
    var d0 = day.getTime();
    var d1 = addDays(day, 1).getTime();
    return events.filter(function (ev) {
      if (ev.allDay) return ev.start <= k && (ev.end ? ev.end > k : ev.start === k);
      var s = new Date(ev.start).getTime();
      var e = ev.end ? new Date(ev.end).getTime() : s;
      return s < d1 && (e > d0 || s >= d0);
    });
  }

  // ---------- Estructura ----------

  function button(className, html, onClick) {
    var b = h('button', className);
    b.type = 'button';
    b.innerHTML = html;
    b.addEventListener('click', onClick);
    return b;
  }

  var ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICON_PREV = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
  var ICON_NEXT = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

  function build() {
    ui = { root: h('div', 'calview') };
    var bar = h('div', 'calview__bar');
    bar.appendChild(button('calview__icon', ICON_CLOSE, close));
    ui.title = h('div', 'calview__title');
    bar.appendChild(ui.title);

    ui.seg = h('div', 'calview__seg');
    ui.segMonth = button('calview__seg-btn', 'Mes', function () { setMode('month'); });
    ui.segWeek = button('calview__seg-btn', 'Semana', function () { setMode('week'); });
    ui.seg.appendChild(ui.segMonth);
    ui.seg.appendChild(ui.segWeek);
    bar.appendChild(ui.seg);

    bar.appendChild(button('calview__icon', ICON_PREV, function () { step(-1); }));
    bar.appendChild(button('calview__today', 'Hoy', function () { view.anchor = new Date(); render(); }));
    bar.appendChild(button('calview__icon', ICON_NEXT, function () { step(1); }));

    ui.body = h('div', 'calview__body');
    ui.note = h('div', 'calview__note');
    ui.root.appendChild(bar);
    ui.root.appendChild(ui.body);
    ui.root.appendChild(ui.note);
    document.body.appendChild(ui.root);

    // Deslizar en horizontal: mes/semana anterior o siguiente.
    var sx = null;
    var sy = null;
    ui.body.addEventListener('touchstart', function (e) {
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    ui.body.addEventListener('touchend', function (e) {
      if (sx === null) return;
      var dx = e.changedTouches[0].clientX - sx;
      var dy = e.changedTouches[0].clientY - sy;
      sx = null;
      if (Math.abs(dx) > SWIPE_PX && Math.abs(dy) < Math.abs(dx) * 0.6) step(dx < 0 ? 1 : -1);
    }, { passive: true });

    ui.root.addEventListener('touchstart', resetIdle, { passive: true });
    ui.root.addEventListener('mousedown', resetIdle);
  }

  function resetIdle() {
    clearTimeout(ui.idle);
    ui.idle = setTimeout(close, IDLE_CLOSE_MS);
  }

  function setMode(mode) {
    view.mode = mode;
    render();
  }

  function step(dir) {
    var a = view.anchor;
    view.anchor = view.mode === 'month'
      ? new Date(a.getFullYear(), a.getMonth() + dir, 1)
      : addDays(a, 7 * dir);
    render();
  }

  // Pinta la estructura al momento y rellena los eventos cuando llegan.
  function render() {
    var token = ++renderToken;
    ui.segMonth.classList.toggle('is-active', view.mode === 'month');
    ui.segWeek.classList.toggle('is-active', view.mode === 'week');
    var draw = view.mode === 'month' ? drawMonth : drawWeek;
    var range = draw([], true);
    ui.note.textContent = '';
    fetchRange(range.from, range.to).then(function (data) {
      if (token !== renderToken) return;
      draw(data.events, false);
      ui.note.textContent = data.errors.length ? '⚠ ' + data.errors.join(' · ') : '';
    }, function (err) {
      if (token === renderToken) ui.note.textContent = '⚠ ' + err.message;
    });
  }

  // ---------- Mes ----------

  function drawMonth(events) {
    var a = view.anchor;
    var first = new Date(a.getFullYear(), a.getMonth(), 1);
    var daysInMonth = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
    var lead = (first.getDay() + 6) % 7;
    var weeks = Math.ceil((lead + daysInMonth) / 7);
    var start = addDays(first, -lead);
    var todayKey = dayKey(new Date());
    var maxChips = weeks === 6 ? 2 : 3;

    ui.title.textContent = cap(MONTHS[a.getMonth()]) + ' ' + a.getFullYear();
    var month = h('div', 'calmonth calmonth--w' + weeks);
    WEEKDAYS.forEach(function (name) { month.appendChild(h('div', 'calmonth__wd', name)); });

    for (var i = 0; i < weeks * 7; i++) {
      var day = addDays(start, i);
      var cell = h('div', 'calmonth__cell');
      if (day.getMonth() !== a.getMonth()) cell.classList.add('is-other');
      if (dayKey(day) === todayKey) cell.classList.add('is-today');
      cell.appendChild(h('span', 'calmonth__num', String(day.getDate())));

      var list = eventsOn(events, day);
      list.slice(0, maxChips).forEach(function (ev) {
        var chip = h('div', 'calchip' + (ev.allDay ? ' calchip--allday' : ''));
        if (ev.allDay) {
          chip.style.background = withAlpha(ev.color, 0.32);
          chip.textContent = ev.title;
        } else {
          var dot = h('span', 'calchip__dot');
          dot.style.background = ev.color;
          chip.appendChild(dot);
          chip.appendChild(h('span', 'calchip__time', hhmm(new Date(ev.start))));
          chip.appendChild(document.createTextNode(ev.title));
        }
        cell.appendChild(chip);
      });
      if (list.length > maxChips) cell.appendChild(h('div', 'calchip calchip--more', '+' + (list.length - maxChips) + ' más'));

      (function (d) {
        cell.addEventListener('click', function () { view.anchor = d; setMode('week'); });
      })(day);
      month.appendChild(cell);
    }

    ui.body.innerHTML = '';
    ui.body.appendChild(month);
    return { from: start, to: addDays(start, weeks * 7) };
  }

  // ---------- Semana ----------

  // Reparte en carriles los eventos que se solapan.
  function layoutDay(items) {
    items.sort(function (x, y) { return x.top - y.top || y.bottom - x.bottom; });
    var cluster = [];
    var lanes = [];
    var clusterEnd = -1;
    function flush() {
      cluster.forEach(function (it) { it.lanes = lanes.length; });
      cluster = [];
      lanes = [];
    }
    items.forEach(function (it) {
      if (it.top >= clusterEnd) { flush(); clusterEnd = -1; }
      var lane = 0;
      while (lane < lanes.length && lanes[lane] > it.top) lane++;
      lanes[lane] = it.bottom;
      it.lane = lane;
      cluster.push(it);
      clusterEnd = Math.max(clusterEnd, it.bottom);
    });
    flush();
    return items;
  }

  function drawWeek(events, initial) {
    var start = startOfWeek(view.anchor);
    var end = addDays(start, 7);
    var now = new Date();
    var todayKey = dayKey(now);
    var last = addDays(end, -1);

    ui.title.textContent = start.getMonth() === last.getMonth()
      ? start.getDate() + '–' + last.getDate() + ' ' + MONTHS[start.getMonth()] + ' ' + last.getFullYear()
      : start.getDate() + ' ' + MONTHS[start.getMonth()].slice(0, 3) + ' – ' + last.getDate() + ' '
        + MONTHS[last.getMonth()].slice(0, 3) + ' ' + last.getFullYear();

    var week = h('div', 'calweek');
    var head = h('div', 'calweek__row calweek__head');
    var allday = h('div', 'calweek__row calweek__allday');
    head.appendChild(h('div', 'calweek__gutter'));
    allday.appendChild(h('div', 'calweek__gutter calweek__gutter-label', 'todo el día'));

    var scroll = h('div', 'calweek__scroll');
    var grid = h('div', 'calweek__row calweek__grid');
    grid.style.height = (24 * HOUR_PX) + 'px';
    var hours = h('div', 'calweek__gutter calweek__hours');
    for (var hr = 1; hr < 24; hr++) {
      var label = h('span', null, pad(hr) + ':00');
      label.style.top = (hr * HOUR_PX) + 'px';
      hours.appendChild(label);
    }
    grid.appendChild(hours);

    for (var i = 0; i < 7; i++) {
      var day = addDays(start, i);
      var isToday = dayKey(day) === todayKey;

      var dh = h('div', 'calweek__day' + (isToday ? ' is-today' : ''));
      dh.appendChild(h('span', 'calweek__wd', WEEKDAYS[i]));
      dh.appendChild(h('span', 'calweek__num', String(day.getDate())));
      head.appendChild(dh);

      var list = eventsOn(events, day);
      var adCell = h('div', 'calweek__adcell');
      list.filter(function (ev) { return ev.allDay; }).forEach(function (ev) {
        var chip = h('div', 'calchip calchip--allday', ev.title);
        chip.style.background = withAlpha(ev.color, 0.32);
        adCell.appendChild(chip);
      });
      allday.appendChild(adCell);

      var col = h('div', 'calweek__col' + (isToday ? ' is-today' : ''));
      var d0 = day.getTime();
      var d1 = addDays(day, 1).getTime();
      var items = list.filter(function (ev) { return !ev.allDay; }).map(function (ev) {
        var s = Math.max(new Date(ev.start).getTime(), d0);
        var e = Math.min(ev.end ? new Date(ev.end).getTime() : s + 3600000, d1);
        return {
          ev: ev,
          top: (s - d0) / 3600000 * HOUR_PX,
          bottom: Math.max((e - d0) / 3600000 * HOUR_PX, (s - d0) / 3600000 * HOUR_PX + 22)
        };
      });
      layoutDay(items).forEach(function (it) {
        var block = h('div', 'calevent');
        block.style.top = it.top + 'px';
        block.style.height = (it.bottom - it.top - 2) + 'px';
        // Solapes en cascada: cada carril se desplaza y se monta un poco sobre el anterior,
        // así los títulos siguen siendo legibles en columnas estrechas.
        var offset = it.lanes > 1 ? it.lane * (100 / (it.lanes + 1)) : 0;
        block.style.left = offset + '%';
        block.style.width = (it.lanes > 1 ? 100 - offset : 100) + '%';
        block.style.zIndex = String(it.lane + 1);
        if (it.lane > 0) block.classList.add('calevent--stacked');
        block.style.background = 'linear-gradient(' + withAlpha(it.ev.color, 0.3) + ',' + withAlpha(it.ev.color, 0.3) + '), var(--surface)';
        block.style.borderLeftColor = it.ev.color;
        block.appendChild(h('div', 'calevent__time', hhmm(new Date(it.ev.start))));
        block.appendChild(h('div', 'calevent__title', it.ev.title));
        (function (ev) {
          block.addEventListener('click', function () { showDetail(ev); });
        })(it.ev);
        col.appendChild(block);
      });

      if (isToday) {
        var line = h('div', 'calweek__now');
        line.style.top = ((now.getTime() - d0) / 3600000 * HOUR_PX) + 'px';
        col.appendChild(line);
      }
      grid.appendChild(col);
    }

    var prevScroll = ui.body.querySelector('.calweek__scroll');
    var keepScroll = !initial && prevScroll ? prevScroll.scrollTop : null;

    scroll.appendChild(grid);
    week.appendChild(head);
    week.appendChild(allday);
    week.appendChild(scroll);
    ui.body.innerHTML = '';
    ui.body.appendChild(week);

    // Al abrir: si la semana incluye hoy, centrado en la hora actual; si no, desde las 7:00.
    var inWeek = now >= start && now < end;
    scroll.scrollTop = keepScroll !== null ? keepScroll
      : Math.max(0, (inWeek ? now.getHours() - 2 : 7) * HOUR_PX);

    return { from: start, to: end };
  }

  // ---------- Ficha de un evento (al tocarlo en la semana) ----------

  function showDetail(ev) {
    var card = h('div', 'caldetail__card');
    var bar = h('div', 'caldetail__bar');
    bar.style.background = ev.color;
    card.appendChild(bar);
    card.appendChild(h('div', 'caldetail__title', ev.title));

    var when;
    if (ev.allDay) {
      when = 'Todo el día';
    } else {
      var s = new Date(ev.start);
      var e = ev.end ? new Date(ev.end) : null;
      when = cap(s.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))
        + ' · ' + hhmm(s) + (e ? ' – ' + hhmm(e) : '');
    }
    card.appendChild(h('div', 'caldetail__when', when));
    card.appendChild(h('div', 'caldetail__cal', ev.calendar));

    var overlay = h('div', 'caldetail');
    overlay.appendChild(card);
    overlay.addEventListener('click', function () { ui.root.removeChild(overlay); });
    ui.root.appendChild(overlay);
  }

  // ---------- Abrir / cerrar ----------

  function open(mode) {
    if (!ui) build();
    cache = {}; // datos frescos cada vez que se abre
    view.mode = mode || 'month';
    view.anchor = new Date();
    ui.root.classList.add('is-open');
    render();
    resetIdle();
  }

  function close() {
    clearTimeout(ui.idle);
    ui.root.classList.remove('is-open');
  }

  return { open: open, close: close };
})();
