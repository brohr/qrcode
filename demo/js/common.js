// Page helpers, and the browser storage that stands in for each party's own system.
var Store = (function () {
  'use strict';
  var PREFIX = 'remittance-demo.';
  return {
    get: function (key, fallback) {
      var raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    },
    set: function (key, value) { localStorage.setItem(PREFIX + key, JSON.stringify(value)); },
    remove: function (key) { localStorage.removeItem(PREFIX + key); },
    clear: function () {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf(PREFIX) === 0) localStorage.removeItem(k); });
    },
    // Fires when another tab changes something.
    onChange: function (run) {
      window.addEventListener('storage', function (e) { if (!e.key || e.key.indexOf(PREFIX) === 0) run(); });
    }
  };
})();

// What the government publishes for anyone to download.
async function downloadFromGovernment(party) {
  var saved = Store.get(party + '.downloads', {});
  if (!Store.get('government.offline', false)) {
    saved = await Credentials.acceptDownloads(saved, Store.get('government.published', {}));
    Store.set(party + '.downloads', saved);
  }
  return saved;
}

function h(tag, attrs) {
  var el = document.createElement(tag);
  Object.keys(attrs || {}).forEach(function (k) {
    var v = attrs[k];
    if (v === null || v === undefined || v === false) return;
    if (k === 'onclick' || k === 'onsubmit' || k === 'onchange' || k === 'oninput') el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  });
  for (var i = 2; i < arguments.length; i++) {
    [].concat(arguments[i]).forEach(function (c) { if (c !== null && c !== undefined && c !== false) el.append(c); });
  }
  return el;
}

function cleanText(value) {
  return value.normalize('NFKC').replace(/[\s\u0000-\u001f]+/g, ' ').trim();
}
function cleanNumber(value) {
  return cleanText(value)
    .replace(/[\u1040-\u1049]/g, function (d) { return d.charCodeAt(0) - 0x1040; }) // Myanmar digits
    .replace(/\s/g, '').toUpperCase();
}
function yen(amount) { return '¥' + amount.toLocaleString('en-US'); }
function longDate(value) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
function shortTime(value) {
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function detailList(rows) {
  return h('dl', {}, rows.map(function (r) { return h('div', {}, h('dt', {}, r[0]), h('dd', {}, r[1])); }));
}
function checkList(checks) {
  return h('ul', { class: 'checks' }, checks.map(function (c) {
    return h('li', { class: c.ok ? 'pass' : 'fail' },
      h('span', { class: 'mark', 'aria-hidden': 'true' }, c.ok ? '✓' : '✕'),
      h('span', {}, h('span', { class: 'sr' }, c.ok ? 'Passed: ' : 'Failed: '), c.ok ? c.label : c.problem));
  }));
}

// Drawings that stand in for photos, so nobody has to use a real face or passport.
var FACE_COUNT = 6;
function face(number, withPassport) {
  var looks = [
    ['#c98f64', '#1f1a17', '#2f6b8a', 'short'], ['#e0ac82', '#2a1c14', '#9a4d6b', 'long'],
    ['#a86f48', '#15110f', '#58743a', 'short glasses'], ['#d39b70', '#3a261a', '#c07a2c', 'bun'],
    ['#b97c52', '#6d6a68', '#5a5478', 'short moustache'], ['#e6b78f', '#17120f', '#2f7a68', 'long glasses']
  ];
  var l = looks[number] || looks[0];
  var has = function (word) { return l[3].indexOf(word) !== -1; };
  var svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#e4e8ed"/>' +
    (has('long') ? '<path d="M32 50a28 30 0 0 1 56 0v42H32z" fill="' + l[1] + '"/>' : '') +
    (has('bun') ? '<circle cx="60" cy="15" r="10" fill="' + l[1] + '"/>' : '') +
    '<path d="M16 120c0-24 18-32 44-32s44 8 44 32z" fill="' + l[2] + '"/>' +
    '<rect x="51" y="72" width="18" height="22" rx="8" fill="' + l[0] + '"/>' +
    '<ellipse cx="60" cy="54" rx="22" ry="27" fill="' + l[0] + '"/>' +
    '<path d="M37 50c0-20 9-28 23-28s23 8 23 28c-5-9-10-13-23-13s-18 4-23 13z" fill="' + l[1] + '"/>' +
    '<circle cx="51" cy="54" r="2.6" fill="#1a1614"/><circle cx="69" cy="54" r="2.6" fill="#1a1614"/>' +
    (has('glasses') ? '<g fill="none" stroke="#1a1614" stroke-width="2"><circle cx="51" cy="54" r="7.5"/><circle cx="69" cy="54" r="7.5"/><path d="M58.5 54h3"/></g>' : '') +
    (has('moustache') ? '<path d="M50 65q10-6 20 0-10 2-20 0z" fill="' + l[1] + '"/>' : '') +
    '<path d="M53 69q7 5 14 0" fill="none" stroke="#6d3a2c" stroke-width="2" stroke-linecap="round"/>' +
    (withPassport ? '<g transform="translate(72 74)"><rect width="34" height="42" rx="3" fill="#6b1f2c"/><circle cx="17" cy="17" r="7" fill="none" stroke="#e2c27a" stroke-width="2"/><text x="17" y="36" font-family="sans-serif" font-size="8" font-weight="700" text-anchor="middle" fill="#e2c27a">DEMO</text><circle cx="1" cy="26" r="5" fill="' + l[0] + '"/></g>' : '') +
    '</svg>';
  return h('img', {
    class: 'face', src: 'data:image/svg+xml,' + encodeURIComponent(svg),
    alt: 'Drawing of sample person ' + (number + 1) + (withPassport ? ' holding a passport' : '')
  });
}

// The strip on every page that says what this is and switches between the three sides.
(function () {
  var here = document.body.dataset.page;
  var pages = [['home', './', 'Start'], ['worker', 'worker.html', "Worker's app"],
    ['government', 'government.html', 'Government'], ['remitter', 'remitter.html', 'Remitter']];
  document.body.prepend(h('header', { class: 'strip' },
    h('p', {}, h('strong', {}, 'Demo with made-up people. '),
      'Not a real government, SBI or Queen Bee service. Do not enter real details.'),
    h('nav', { 'aria-label': 'Demo pages' }, pages.map(function (p) {
      return h('a', { href: p[1], 'aria-current': p[0] === here ? 'page' : null }, p[2]);
    }))));
})();
