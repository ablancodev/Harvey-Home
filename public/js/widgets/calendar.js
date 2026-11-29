// Agenda: próximos eventos agrupados por día (Hoy, Mañana, jueves 4 dic…).
// Al tocarla se abre el calendario completo (options.view: 'month' | 'week').
(function () {
  function pad(n) { return String(n).padStart(2, '0'); }

  function dayKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  // 'YYYY-MM-DD' -> Date local a mediodía (evita saltos de zona horaria).
  function fromKey(key) {
    return new Date(key + 'T12:00:00');
  }

  function dayLabel(key, todayKey, tomorrowKey) {
    if (key === todayKey) return 'Hoy';
    if (key === tomorrowKey) return 'Mañana';
    return fromKey(key).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '');
  }

  // Día bajo el que se muestra: los que ya han empezado (varios días) van a "Hoy".
  function groupKey(ev, todayKey) {
    var key = ev.allDay ? ev.start : dayKey(new Date(ev.start));
    return key < todayKey ? todayKey : key;
  }

  function timeOf(ev, todayKey) {
    if (ev.allDay) {
      if (ev.end && fromKey(ev.end) - fromKey(ev.start) > 24 * 3600 * 1000) {
        var last = fromKey(ev.end);
        last.setDate(last.getDate() - 1);
        return 'Hasta ' + last.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
      }
      return 'Todo el día';
    }
    var start = new Date(ev.start);
    if (dayKey(start) < todayKey) return 'En curso';
    return pad(start.getHours()) + ':' + pad(start.getMinutes());
  }

  Harvey.widget('calendar', {
    every: 10 * 60,

    mount: function (ctx) {
      ctx.el.appendChild(Harvey.h('div', 'widget__label', ctx.options.label || 'Agenda'));
      ctx.state.list = Harvey.h('div', 'agenda');
      ctx.state.note = Harvey.h('div', 'agenda__note');
      ctx.el.appendChild(ctx.state.list);
      ctx.el.appendChild(ctx.state.note);
      ctx.el.addEventListener('click', function () { Harvey.calendarView.open(ctx.options.view); });
    },

    update: function (ctx) {
      return Harvey.getJson('api/w/calendar').then(function (data) {
        var h = Harvey.h;
        var list = ctx.state.list;
        list.innerHTML = '';
        ctx.state.note.textContent = data.errors.length ? '⚠ ' + data.errors.join(' · ') : '';

        if (!data.configured) {
          list.appendChild(h('div', 'agenda__empty', 'Añade tus calendarios en CALENDARS (.env del hub)'));
          return;
        }

        var now = new Date();
        var todayKey = dayKey(now);
        var tomorrow = new Date(now.getTime() + 24 * 3600 * 1000);
        var tomorrowKey = dayKey(tomorrow);

        // Los de hoy que ya han terminado no se muestran.
        var events = data.events.filter(function (ev) {
          if (ev.allDay) return !ev.end || ev.end > todayKey;
          return !ev.end || new Date(ev.end) > now;
        });

        if (!events.length) {
          list.appendChild(h('div', 'agenda__empty', 'Nada en los próximos días'));
          return;
        }

        var lastKey = null;
        events.forEach(function (ev) {
          var key = groupKey(ev, todayKey);
          if (key !== lastKey) {
            list.appendChild(h('div', 'agenda__day' + (key === todayKey ? ' is-today' : ''), dayLabel(key, todayKey, tomorrowKey)));
            lastKey = key;
          }
          var row = h('div', 'agenda__event');
          var bar = h('span', 'agenda__bar');
          bar.style.background = ev.color;
          row.appendChild(bar);
          row.appendChild(h('span', 'agenda__time', timeOf(ev, todayKey)));
          row.appendChild(h('span', 'agenda__title', ev.title));
          list.appendChild(row);
        });
      });
    }
  });
})();
