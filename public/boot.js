// Выполняется до первого кадра: сразу ставит выбранный стиль и иконку, чтобы не мелькала тема по умолчанию.
(function () {
  var icon = 'gold';
  try {
    var s = JSON.parse(localStorage.getItem('fermata.settings') || '{}');
    var style = (s.look === 2 && s.style) || 'cloth'; // до второй версии оформления показываем новое
    document.documentElement.dataset.style = style;
    document.documentElement.dataset.tone = style === 'light' || style === 'paper' ? 'light' : 'dark';
    if (/^[a-z]+$/.test(s.icon || '')) icon = s.icon;
  } catch (e) { /* первый запуск */ }
  [['icon', '.svg'], ['apple-touch-icon', '-180.png'], ['manifest', '.webmanifest']].forEach(function (x) {
    var link = document.createElement('link');
    link.rel = x[0];
    link.href = './icons/' + icon + x[1];
    document.head.appendChild(link);
  });
})();
