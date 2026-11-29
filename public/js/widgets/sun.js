// Amanecer y atardecer, con la posición del sol sobre un arco.
(function () {
  var W = 200;
  var H = 90;

  function time(iso) {
    return iso.slice(11, 16);
  }

  // Punto del arco (semielipse) para una fracción 0..1 del día solar.
  function point(t) {
    var a = Math.PI * (1 - t);
    return { x: W / 2 + Math.cos(a) * (W / 2 - 10), y: H - Math.sin(a) * (H - 12) };
  }

  Harvey.widget('sun', {
    every: 5 * 60,

    mount: function (ctx) {
      ctx.el.appendChild(Harvey.h('div', 'widget__label', 'Sol'));
      ctx.state.arc = Harvey.h('div', 'sun__arc');
      ctx.state.times = Harvey.h('div', 'sun__times');
      ctx.el.appendChild(ctx.state.arc);
      ctx.el.appendChild(ctx.state.times);
    },

    update: function (ctx) {
      return Harvey.getJson('api/w/weather').then(function (data) {
        var today = data.days[0];
        var rise = new Date(today.sunrise).getTime();
        var set = new Date(today.sunset).getTime();
        var t = Math.max(0, Math.min(1, (Date.now() - rise) / (set - rise)));
        var p = point(t);
        var start = point(0);
        var end = point(1);
        var up = Date.now() > rise && Date.now() < set;

        var arcPath = 'M' + start.x + ' ' + start.y + ' A' + (W / 2 - 10) + ' ' + (H - 12) + ' 0 0 1 ' + end.x + ' ' + end.y;
        ctx.state.arc.innerHTML =
          '<svg viewBox="0 0 ' + W + ' ' + (H + 4) + '" aria-hidden="true">'
          + '<path d="' + arcPath + '" class="sun__track" fill="none" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>'
          + '<line x1="0" y1="' + H + '" x2="' + W + '" y2="' + H + '" class="sun__horizon" stroke-width="2"/>'
          + (up
            ? '<circle cx="' + p.x + '" cy="' + p.y + '" r="16" fill="rgba(255,159,10,0.25)"/>'
              + '<circle cx="' + p.x + '" cy="' + p.y + '" r="9" fill="#ff9f0a"/>'
            : '')
          + '</svg>';

        ctx.state.times.innerHTML =
          '<div><small>Amanecer</small>' + time(today.sunrise) + '</div>'
          + '<div><small>Atardecer</small>' + time(today.sunset) + '</div>';
      });
    }
  });
})();
