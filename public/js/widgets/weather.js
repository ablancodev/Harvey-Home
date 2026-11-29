/*
 * Widgets de tiempo: 'weather' (ahora) y 'forecast' (próximos días).
 * Ambos leen /api/w/weather (el hub lo cachea). Iconos SVG propios: los emojis
 * de tiempo no existen en Android 5/6.
 */
(function () {
  // Colores por clase (i-*): los pone el tema en styles.css.
  var SUN = '<circle class="i-sun" cx="24" cy="24" r="8"/>'
    + '<g class="i-sun-rays" stroke-width="3" stroke-linecap="round">'
    + '<path d="M24 6v5M24 37v5M6 24h5M37 24h5M11.3 11.3l3.5 3.5M33.2 33.2l3.5 3.5M11.3 36.7l3.5-3.5M33.2 14.8l3.5-3.5"/></g>';
  var MOON = '<path d="M30 8a16 16 0 1 0 12 24A13 13 0 0 1 30 8z" class="i-moon"/>';
  var CLOUD = '<path d="M15 38h20a8 8 0 0 0 0-16 11 11 0 0 0-21-2 9 9 0 0 0 1 18z" class="i-cloud"/>';

  function small(svg) {
    return '<g transform="translate(-6 -8) scale(0.8)">' + svg + '</g>';
  }

  function drops(className) {
    return '<g class="' + className + '" stroke-width="3" stroke-linecap="round">'
      + '<path d="M17 41l-2 5M25 41l-2 5M33 41l-2 5"/></g>';
  }

  var ICONS = {
    clear: SUN,
    night: MOON,
    partly: small(SUN) + CLOUD,
    partlyNight: small(MOON) + CLOUD,
    cloudy: CLOUD,
    fog: '<g class="i-fog" stroke-width="3" stroke-linecap="round"><path d="M8 18h32M12 25h26M8 32h32M14 39h22"/></g>',
    drizzle: CLOUD + drops('i-drizzle'),
    rain: CLOUD + drops('i-rain'),
    snow: CLOUD + '<g class="i-snow"><circle cx="17" cy="44" r="2.5"/><circle cx="25" cy="44" r="2.5"/><circle cx="33" cy="44" r="2.5"/></g>',
    storm: CLOUD + '<path d="M26 36l-6 8h5l-3 7 9-10h-5l3-5z" class="i-bolt"/>'
  };

  // Códigos WMO de Open-Meteo agrupados.
  function describe(code, isDay) {
    var day = isDay !== false;
    if (code === 0) return [day ? 'clear' : 'night', 'Despejado'];
    if (code <= 2) return [day ? 'partly' : 'partlyNight', 'Poco nuboso'];
    if (code === 3) return ['cloudy', 'Nublado'];
    if (code <= 48) return ['fog', 'Niebla'];
    if (code <= 57) return ['drizzle', 'Llovizna'];
    if (code <= 67) return ['rain', 'Lluvia'];
    if (code <= 77) return ['snow', 'Nieve'];
    if (code <= 82) return ['rain', 'Chubascos'];
    if (code <= 86) return ['snow', 'Chubascos de nieve'];
    return ['storm', 'Tormenta'];
  }

  function icon(name, className) {
    var el = Harvey.h('div', 'icon ' + className);
    el.innerHTML = '<svg viewBox="0 0 48 52" aria-hidden="true">' + ICONS[name] + '</svg>';
    return el;
  }

  var WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

  Harvey.widget('weather', {
    every: 10 * 60,

    mount: function (ctx) {
      ctx.state.top = Harvey.h('div', 'weather__top');
      ctx.state.temp = Harvey.h('div', 'weather__temp', '--°');
      ctx.state.desc = Harvey.h('div', 'weather__desc', ' ');
      ctx.state.range = Harvey.h('div', 'weather__range', ' ');
      ctx.el.appendChild(ctx.state.top);
      ctx.el.appendChild(ctx.state.temp);
      ctx.el.appendChild(ctx.state.desc);
      ctx.el.appendChild(ctx.state.range);
    },

    update: function (ctx) {
      return Harvey.getJson('api/w/weather').then(function (data) {
        var cur = describe(data.current.code, data.current.isDay);
        var today = data.days[0];
        ctx.state.top.innerHTML = '';
        ctx.state.top.appendChild(Harvey.h('div', 'widget__label', ctx.options.label || 'Ahora'));
        ctx.state.top.appendChild(icon(cur[0], 'weather__icon'));
        ctx.state.temp.textContent = Math.round(data.current.temp) + '°';
        ctx.state.desc.textContent = cur[1];
        ctx.state.range.textContent = 'Máx ' + Math.round(today.max) + '°  Mín ' + Math.round(today.min) + '°';
      });
    }
  });

  Harvey.widget('forecast', {
    every: 10 * 60,

    mount: function (ctx) {
      ctx.el.appendChild(Harvey.h('div', 'widget__label', 'Próximos días'));
      ctx.state.days = Harvey.h('div', 'forecast__days');
      ctx.el.appendChild(ctx.state.days);
    },

    update: function (ctx) {
      return Harvey.getJson('api/w/weather').then(function (data) {
        var h = Harvey.h;
        ctx.state.days.innerHTML = '';
        data.days.slice(1, 4).forEach(function (day) {
          var row = h('div', 'forecast__day');
          row.appendChild(h('div', 'forecast__name', WEEKDAYS[new Date(day.date + 'T12:00').getDay()]));
          row.appendChild(icon(describe(day.code)[0], 'forecast__icon'));
          row.appendChild(h('div', 'forecast__rain', day.rain ? day.rain + '%' : ''));
          var temps = h('div', 'forecast__temps', Math.round(day.max) + '°');
          temps.appendChild(h('span', 'forecast__min', Math.round(day.min) + '°'));
          row.appendChild(temps);
          ctx.state.days.appendChild(row);
        });
      });
    }
  });
})();
