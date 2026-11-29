/*
 * Galería: pase de fotos con fundido. Al tocar, marco de fotos a pantalla completa
 * (otro toque lo cierra). El orden se baraja en cada vuelta.
 *
 * options: { interval: segundos entre fotos (15) }
 */
(function () {
  // Dos capas <img> que se alternan para hacer el fundido.
  function crossfader(container, className) {
    var layers = [Harvey.h('img', className), Harvey.h('img', className)];
    var front = 0;
    layers.forEach(function (img) {
      img.alt = '';
      container.appendChild(img);
    });
    return function show(url) {
      var next = layers[1 - front];
      var loader = new Image();
      // Se precarga antes de mostrar: nada de fotos a medio pintar.
      loader.onload = function () {
        next.src = url;
        next.classList.add('is-visible');
        layers[front].classList.remove('is-visible');
        front = 1 - front;
      };
      loader.src = url;
    };
  }

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  var frame = null;

  function openFrame(ctx) {
    if (!frame) {
      frame = { root: Harvey.h('div', 'photoframe') };
      frame.show = crossfader(frame.root, 'photoframe__img');
      frame.root.addEventListener('click', function () {
        frame.root.classList.remove('is-open');
      });
      document.body.appendChild(frame.root);
    }
    if (ctx.state.current) frame.show(ctx.state.current);
    frame.root.classList.add('is-open');
  }

  function advance(ctx) {
    var s = ctx.state;
    if (!s.photos.length) return;
    if (!s.queue.length) s.queue = shuffle(s.photos);
    s.current = s.queue.shift();
    s.show(s.current);
    if (frame && frame.root.classList.contains('is-open')) frame.show(s.current);
  }

  Harvey.widget('photos', {
    every: 5 * 60,

    mount: function (ctx) {
      var s = ctx.state;
      s.photos = [];
      s.queue = [];
      s.show = crossfader(ctx.el, 'photos__img');
      s.empty = Harvey.h('div', 'photos__empty');
      ctx.el.appendChild(s.empty);
      ctx.el.addEventListener('click', function () { openFrame(ctx); });
      setInterval(function () { advance(ctx); }, (ctx.options.interval || 15) * 1000);
    },

    update: function (ctx) {
      return Harvey.getJson('api/w/photos').then(function (data) {
        var s = ctx.state;
        var first = !s.photos.length;
        s.photos = data.photos;
        // Las que ya no existen salen de la cola.
        s.queue = s.queue.filter(function (url) { return s.photos.indexOf(url) !== -1; });
        s.empty.textContent = s.photos.length ? '' : 'Añade fotos a la carpeta ' + data.dir + '/ del hub';
        s.empty.style.display = s.photos.length ? 'none' : '';
        if (first) advance(ctx);
      });
    }
  });
})();
