(function () {
  'use strict';

  // The labels are written into the QR code, one "Label: value" line per field.
  // Software that reads the code depends on them, so change them with care.
  var FIELDS = [
    { id: 'name', label: 'Name', clean: cleanText, missing: 'Enter your name.' },
    { id: 'father', label: "Father's name", clean: cleanText, missing: "Enter your father's name." },
    {
      id: 'passport', label: 'Passport number', clean: cleanNumber, missing: 'Enter your passport number.',
      pattern: /^[A-Z0-9]{5,20}$/, invalid: 'Use only letters and numbers, at least 5 of them.'
    },
    {
      id: 'owic', label: 'OWIC number', clean: cleanNumber, missing: 'Enter your OWIC number.',
      pattern: /^(?=.*\d)[A-Z0-9\/-]+$/, invalid: 'Use only letters, numbers, / and -, with at least one number.'
    }
  ];

  var $ = function (id) { return document.getElementById(id); };

  // NFKC turns the full-width characters typed on Japanese keyboards into plain ones.
  function cleanText(value) {
    return value.normalize('NFKC').replace(/\s+/g, ' ').trim();
  }

  function cleanNumber(value) {
    return cleanText(value)
      .replace(/[\u1040-\u1049]/g, function (d) { return d.charCodeAt(0) - 0x1040; }) // Myanmar digits
      .replace(/\s/g, '')
      .toUpperCase();
  }

  function showError(field, message) {
    var error = $(field.id + '-error');
    error.textContent = message;
    error.hidden = !message;
    if (message) $(field.id).setAttribute('aria-invalid', 'true');
    else $(field.id).removeAttribute('aria-invalid');
  }

  function check(field) {
    var value = field.clean($(field.id).value);
    var message = '';
    if (!value) message = field.missing;
    else if (field.pattern && !field.pattern.test(value)) message = field.invalid;
    showError(field, message);
    return message ? null : value;
  }

  function drawQr(text) {
    qrcode.stringToBytes = function (s) { return Array.from(new TextEncoder().encode(s)); };
    var qr = qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();

    var margin = 4; // blank border, in modules, that scanners need
    var count = qr.getModuleCount();
    var size = count + margin * 2;
    var scale = Math.ceil(1000 / size);
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = size * scale;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    for (var row = 0; row < count; row++) {
      for (var col = 0; col < count; col++) {
        if (qr.isDark(row, col)) ctx.fillRect((col + margin) * scale, (row + margin) * scale, scale, scale);
      }
    }
    return canvas.toDataURL('image/png');
  }

  function showEntry(focusId) {
    $('result').hidden = true;
    $('entry').hidden = false;
    $('qr').removeAttribute('src');
    $('download').removeAttribute('href');
    $('details').textContent = '';
    window.scrollTo(0, 0);
    $(focusId).focus();
  }

  $('form').addEventListener('submit', function (event) {
    event.preventDefault();
    var values = FIELDS.map(check);
    var firstBad = values.indexOf(null);
    if (firstBad !== -1) {
      $(FIELDS[firstBad].id).focus();
      return;
    }

    var image = drawQr(FIELDS.map(function (field, i) {
      return field.label + ': ' + values[i];
    }).join('\n'));
    $('qr').src = image;
    $('download').href = image;

    $('details').textContent = '';
    FIELDS.forEach(function (field, i) {
      var row = document.createElement('div');
      var term = document.createElement('dt');
      var detail = document.createElement('dd');
      term.textContent = field.label;
      detail.textContent = values[i];
      row.append(term, detail);
      $('details').append(row);
    });

    $('entry').hidden = true;
    $('result').hidden = false;
    window.scrollTo(0, 0);
    $('result-title').focus({ preventScroll: true });
  });

  FIELDS.forEach(function (field) {
    $(field.id).addEventListener('input', function () { showError(field, ''); });
  });

  $('edit').addEventListener('click', function () { showEntry('name'); });
  $('clear').addEventListener('click', function () {
    $('form').reset();
    showEntry('name');
  });
})();
