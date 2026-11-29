// Reloj tipo StandBy: horas y minutos apilados, fecha corta encima.
// Debajo, el interruptor de tema claro/oscuro (options.themeSwitch: false lo quita).
Harvey.widget('clock', {
  every: 1,

  mount: function (ctx) {
    var h = Harvey.h;
    ctx.state.date = h('div', 'clock__date');
    ctx.state.hours = h('div', 'clock__hours');
    ctx.state.minutes = h('div', 'clock__minutes');
    ctx.el.appendChild(ctx.state.date);
    ctx.el.appendChild(ctx.state.hours);
    ctx.el.appendChild(ctx.state.minutes);
    if (ctx.options.themeSwitch !== false) ctx.el.appendChild(Harvey.theme.switchEl());
  },

  update: function (ctx) {
    var now = new Date();
    var key = now.getHours() + ':' + now.getMinutes();
    if (key === ctx.state.last) return;
    ctx.state.last = key;

    ctx.state.hours.textContent = String(now.getHours()).padStart(2, '0');
    ctx.state.minutes.textContent = String(now.getMinutes()).padStart(2, '0');

    var weekday = now.toLocaleDateString('es-ES', { weekday: 'long' });
    var day = now.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
    ctx.state.date.innerHTML = '';
    ctx.state.date.appendChild(document.createTextNode(weekday + ' '));
    ctx.state.date.appendChild(Harvey.h('span', null, day));
  }
});
