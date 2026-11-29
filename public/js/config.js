/*
 * Disposición del dashboard: una lista de páginas que se pasan deslizando.
 * Cada página es una rejilla de 4 columnas × 2 filas pensada para 1024×600 en horizontal.
 * w/h = columnas/filas que ocupa. `every` sobrescribe el refresco del widget. `options` le llega en ctx.options.
 */
Harvey.layout = [
  [
    { type: 'clock', w: 2, h: 2 },
    { type: 'weather', w: 1, h: 1 },
    { type: 'forecast', w: 1, h: 1 },
    { type: 'homeassistant', w: 1, h: 1, options: { autoCloseMinutes: 10 } },
    { type: 'voice', w: 1, h: 1, options: { name: 'Harvey' } }
  ],
  [
    { type: 'photos', w: 2, h: 2, options: { interval: 15 } },
    { type: 'calendar', w: 2, h: 2 }
    // { type: 'sun', w: 1, h: 1 },
  ]
];
