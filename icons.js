/* ===== Набор SVG-значков (вместо эмодзи) ===== */
(function () {
  'use strict';
  var CATEGORY = {
  "salads": "<path d=\"M4 13h16a8 8 0 0 1-16 0z\"/><path d=\"M8 13V9m4 4V6m4 7V9\"/>",
  "ufo": "<ellipse cx=\"12\" cy=\"13\" rx=\"9\" ry=\"3.5\"/><path d=\"M7.5 11a4.5 4.5 0 0 1 9 0\"/>",
  "korean": "<path d=\"M4 14h16a8 8 0 0 1-16 0z\"/><path d=\"M9 9V6m6 3V6\"/>",
  "noodles": "<path d=\"M4 14h16a8 8 0 0 1-16 0z\"/><path d=\"M7 14 18 4m-7 10L20 6\"/>",
  "pizza": "<path d=\"M12 21 4.5 5.5a15 15 0 0 1 15 0z\"/><path d=\"M6 8.5a12 12 0 0 1 12 0\"/><circle cx=\"10\" cy=\"12\" r=\"1\"/><circle cx=\"13.5\" cy=\"15.5\" r=\"1\"/>",
  "hot-rolls": "<path d=\"M12 3c3 4 6 6.5 6 10a6 6 0 0 1-12 0c0-2 1-3.8 2.5-5.5.5 1.5 1.5 2.5 2.5 2.5C11 8 11 5.5 12 3z\"/>",
  "rolls": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  "sets": "<rect x=\"4\" y=\"4\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"13\" y=\"4\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"4\" y=\"13\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"13\" y=\"13\" width=\"7\" height=\"7\" rx=\"1.5\"/>",
  "baked-rolls": "<circle cx=\"12\" cy=\"15\" r=\"6\"/><circle cx=\"12\" cy=\"15\" r=\"2\"/><path d=\"M8 6c1-1.5 2 1.5 3 0m2 0c1-1.5 2 1.5 3 0\"/>",
  "fried": "<path d=\"M6.5 10 5.5 20h13l-1-10\"/><path d=\"M8.5 10V4m3.5 6V3m3.5 7V4\"/><path d=\"M5.5 13h13\"/>",
  "pizza-rolls": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M12 12V4m0 8 6.5 4.5\"/>",
  "snacks": "<path d=\"M8.5 21 5 10.5a7 7 0 0 1 14 0L15.5 21z\"/><path d=\"M5 10.5h14\"/>",
  "hot": "<path d=\"M5 11h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z\"/><path d=\"M3 11h18m-12-3c0-2 6-2 6 0\"/>",
  "pies": "<path d=\"M4 13h16v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z\"/><path d=\"M4 13c0-4 3.5-6.5 8-6.5s8 2.5 8 6.5\"/><path d=\"M9.5 10V8.5m5 1.5V8.5\"/>",
  "buuzy": "<path d=\"M5 17a7 7 0 0 1 14 0v1H5z\"/><path d=\"M9 11.5V9.5m3 1V8m3 3.5V9.5\"/>",
  "burgers": "<path d=\"M4.5 10a7.5 7.5 0 0 1 15 0z\"/><path d=\"M4.5 13.5h15\"/><path d=\"M4.5 16h15v.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z\"/>",
  "drinks": "<path d=\"M7 4h10l-1.2 15a2 2 0 0 1-2 1.8h-3.6a2 2 0 0 1-2-1.8z\"/><path d=\"M7.6 10h8.8\"/>",
  "dessert": "<path d=\"M8 11a4 4 0 0 1 8 0z\"/><path d=\"m8 11 4 10 4-10\"/><path d=\"M12 4.5V3\"/>",
  "dish": "<path d=\"M6 3v6a2.5 2.5 0 0 0 5 0V3\"/><path d=\"M8.5 3v18\"/><path d=\"M17 21V3c-2.2 1.5-3 4-3 7s1 3 3 3\"/>"
};
  var UI = {
  "plus": "<path d=\"M12 5v14M5 12h14\"/>",
  "trash": "<path d=\"M4 7h16\"/><path d=\"M9 7V4h6v3\"/><path d=\"M6 7l1 13h10l1-13\"/><path d=\"M10 11v5m4-5v5\"/>",
  "close": "<path d=\"M6 6l12 12M18 6 6 18\"/>",
  "lock": "<rect x=\"5\" y=\"10.5\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 10.5V8a4 4 0 0 1 8 0v2.5\"/><path d=\"M12 15v2\"/>",
  "arrow": "<path d=\"M5 12h14m-5-5 5 5-5 5\"/>",
  "check": "<path d=\"m5 12.5 4.5 4.5L19 7.5\"/>",
  "image": "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"14\" rx=\"2\"/><circle cx=\"9\" cy=\"10.5\" r=\"1.6\"/><path d=\"m4 17 5-4.5 4 3.5 3-2.5 4 3.5\"/>"
};
  var LABELS = {"salads": "Салаты", "ufo": "Бургеры УФО", "korean": "Корейская кухня", "noodles": "Лапша и рис", "pizza": "Пицца", "hot-rolls": "Горячие роллы", "rolls": "Роллы", "sets": "Наборы", "baked-rolls": "Запечённые роллы", "fried": "Фритюр", "pizza-rolls": "Пицца-роллы", "snacks": "Закуски", "hot": "Горячее", "pies": "Пироги", "buuzy": "Буузы и гёдза", "burgers": "Бургеры", "drinks": "Напитки", "dessert": "Десерты", "dish": "Общий значок"};
  var ATTR = ' viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  function cat(key, cls) {
    var inner = CATEGORY[key] || CATEGORY.dish;
    return '<svg class="' + (cls || 'menu-icon') + '"' + ATTR + '>' + inner + '</svg>';
  }
  function ui(name, cls) {
    return '<svg class="ico ' + (cls || '') + '"' + ATTR.replace('fill="none"', 'fill="none" stroke="currentColor"') + '>' + (UI[name] || '') + '</svg>';
  }
  window.Icons = { cat: cat, ui: ui, keys: Object.keys(CATEGORY), labels: LABELS };
})();
