// The worker's app. Two pretend phones share this page, each with its own storage and key.
(function () {
  'use strict';
  var app = document.getElementById('app');
  var phone = Store.get('ui.phone', 1);
  var view = 'start';     // start | form | restore | backup | send
  var draft = null;       // what is being typed, kept while the page redraws
  var restored = null;    // the ID read from a backup QR code
  var drawing = 0;

  var FIELDS = [
    { id: 'name', label: 'Name', hint: 'As printed in your passport', clean: cleanText, missing: 'Enter your name.' },
    { id: 'father', label: "Father's name", clean: cleanText, missing: "Enter your father's name." },
    { id: 'passport', label: 'Passport number', clean: cleanNumber, missing: 'Enter your passport number.',
      pattern: /^[A-Z0-9]{5,20}$/, invalid: 'Use only letters and numbers, at least 5 of them.' },
    { id: 'owic', label: 'OWIC number', hint: 'The number on your Overseas Worker ID Card', clean: cleanNumber,
      missing: 'Enter your OWIC number.', pattern: /^(?=.*\d)[A-Z0-9\/-]+$/,
      invalid: 'Use only letters, numbers, / and -, with at least one number.' }
  ];
  var SAMPLES = [
    { title: 'Aung Aung, all details correct', selfie: 0,
      details: { name: 'SAMPLE AUNG AUNG', father: 'SAMPLE BA MAUNG', passport: 'XX000101', owic: 'DEMO/000101' } },
    { title: 'Thida, passport number has a typo', selfie: 1,
      details: { name: 'SAMPLE THIDA', father: 'SAMPLE KO GYI', passport: 'XX000120', owic: 'DEMO/000102' } },
    { title: "Someone using Su Su's details, wrong face", selfie: 5,
      details: { name: 'SAMPLE SU SU', father: 'SAMPLE HLA HLA', passport: 'XX000104', owic: 'DEMO/000104' } }
  ];

  function key(name) { return 'phone' + phone + '.' + name; }
  function phoneId() {
    var id = Store.get(key('phoneId'), null);
    if (!id) { id = Credentials.randomId(9); Store.set(key('phoneId'), id); }
    return id;
  }
  async function phoneKeyText() {
    return CONFIG.tieToPhone ? Credentials.exportPhoneKey((await PhoneKey.get(phone)).publicKey) : null;
  }
  function go(next) { view = next; render(true); }
  function button(text, onclick, primary) {
    return h('button', { type: 'button', class: primary ? 'primary' : null, onclick: onclick }, text);
  }
  function title(text) { return h('h1', { tabindex: '-1' }, text); }
  function alertBox(text) { return h('p', { class: 'alert', role: 'alert' }, text); }

  // Checks the saved ID on the phone itself, without asking the government.
  async function checkSaved(token) {
    var result = await Credentials.checkId(token, await downloadFromGovernment('phone' + phone));
    if (result.id && CONFIG.tieToPhone) {
      result.checks.push({
        id: 'thisPhone', ok: result.id.phoneKey === await phoneKeyText(),
        label: 'The ID was approved for this phone', problem: 'This ID was approved for a different phone.'
      });
      result.ok = result.checks.every(function (c) { return c.ok; });
    }
    return result;
  }

  async function render(moveFocus) {
    var turn = ++drawing;
    var content = await build();
    if (turn !== drawing) return;
    document.getElementById('phones').replaceChildren.apply(document.getElementById('phones'), [1, 2].map(function (n) {
      return h('button', {
        type: 'button', 'aria-pressed': String(n === phone),
        onclick: function () { phone = n; Store.set('ui.phone', n); draft = restored = null; go('start'); }
      }, 'Phone ' + n);
    }));
    app.replaceChildren.apply(app, content.filter(Boolean));
    if (moveFocus) {
      window.scrollTo(0, 0);
      var heading = app.querySelector('h1');
      if (heading) heading.focus({ preventScroll: true });
    }
  }

  async function build() {
    if (view === 'form') return form();
    if (view === 'restore') return restore();

    var requestId = Store.get(key('request'), null);
    var request = requestId && GovernmentInbox.status(requestId);
    if (request && request.status === 'approved') {
      // Save the ID only if it passes the same checks as at every later opening.
      var arrived = await checkSaved(request.issued);
      Store.remove(key('request'));
      if (arrived.ok) Store.set(key('id'), request.issued);
      request = null;
    }
    if (request && request.status === 'pending') return waiting();
    if (request && request.status === 'returned') return returned(request);
    if (request && request.status === 'locked') return locked();

    var token = Store.get(key('id'), null);
    if (!token) return welcome();
    var saved = await checkSaved(token);
    if (!saved.ok) return invalid(saved);
    if (view === 'send') return send(saved.id, token);
    if (view === 'backup') return backup(saved.id, token);
    return home(saved);
  }

  function welcome() {
    return [title('Set up your remittance ID'),
      h('p', { class: 'lead' }, 'The Myanmar government checks who you are once. After that you can send money home from this phone.'),
      button('Apply for a remittance ID', function () { draft = null; go('form'); }, true),
      button('I have a backup QR code', function () { restored = null; go('restore'); })];
  }

  function invalid(saved) {
    var problem = saved.checks.find(function (c) { return !c.ok; }).problem;
    return [title("You can't send money yet"), alertBox(problem),
      h('p', { class: 'lead' }, 'Set up your remittance ID again to continue.'),
      button('Go to setup', function () { Store.remove(key('id')); go('start'); }, true)];
  }

  function waiting() {
    return [title('Waiting for government review'),
      h('p', { class: 'lead' }, 'Your request has been sent. You can close the app. This screen changes when there is an answer.'),
      h('a', { class: 'primary', href: 'government.html' }, 'Demo: open the government side')];
  }
  function locked() {
    return [title('Too many tries'),
      alertBox('Your request was returned ' + CONFIG.maxReturns + ' times, so this phone can no longer apply.'),
      h('p', { class: 'lead' }, 'Contact the government office. Staff can allow another try.')];
  }

  function returned(request) {
    if (!draft) draft = Store.get(key('sent'), null);
    if (!draft) return welcome();
    draft.problems = request.problems;
    draft.triesLeft = request.triesLeft;
    return draft.kind === 'move' ? restore() : form();
  }

  function selfiePicker() {
    var wrong = (draft.problems || []).indexOf('selfie') !== -1;
    return h('fieldset', { class: 'field' + (wrong ? ' wrong' : '') },
      h('legend', {}, 'Selfie holding your passport'),
      h('p', { class: 'hint' }, 'The demo uses drawings and never opens your camera. Pick one.'),
      wrong && h('p', { class: 'error' }, 'The photo was unclear or did not match. Take another.'),
      h('div', { class: 'faces' }, Array.from({ length: FACE_COUNT }, function (_, n) {
        return h('label', {},
          h('input', { type: 'radio', name: 'selfie', checked: draft.selfie === n,
            onchange: function () { draft.selfie = n; } }),
          face(n, true));
      })),
      h('p', { class: 'error', id: 'selfie-error', hidden: true }, 'Choose a photo.'));
  }

  function returnedMessage() {
    if (!draft.triesLeft || !(draft.problems || []).length) return null;
    return alertBox('The government could not match your request. Check the parts marked below and send it again. ' +
      (draft.triesLeft === 1 ? 'You have 1 try left.' : 'You have ' + draft.triesLeft + ' tries left.'));
  }

  async function submit(kind) {
    var message = document.getElementById('send-error');
    try {
      var id = GovernmentInbox.submit({
        kind: kind, phoneId: phoneId(), phoneKey: await phoneKeyText(),
        phoneKeyMethod: Credentials.CURRENT_METHOD, details: draft.details, oldId: kind === 'move' ? restored || draft.oldId : null,
        selfie: draft.selfie, moreInfo: draft.moreInfo || ''
      }, Store.get(key('request'), null));
      Store.set(key('request'), id);
      Store.set(key('sent'), { kind: kind, details: draft.details, selfie: draft.selfie,
        moreInfo: draft.moreInfo || '', oldId: restored || draft.oldId || null });
      draft = restored = null;
      go('start');
    } catch (e) {
      message.textContent = e.message === 'offline'
        ? 'The government system is offline. Your details are still here, so try again later.'
        : e.message === 'locked' ? 'This phone can no longer apply. Contact the government office.'
          : 'Your request could not be sent. Try again.';
      message.hidden = false;
    }
  }

  function form() {
    if (!draft) draft = { kind: 'new', details: { name: '', father: '', passport: '', owic: '' }, selfie: null };
    var problems = draft.problems || [];
    var correcting = problems.length > 0;
    return [title(correcting ? 'Check your details' : 'Your details'),
      returnedMessage(),
      !correcting && h('div', { class: 'samples' }, h('p', {}, h('strong', {}, 'Demo: '), 'fill in with a sample person'),
        SAMPLES.map(function (s) {
          return button(s.title, function () {
            draft.details = Object.assign({}, s.details);
            draft.selfie = s.selfie;
            render();
          });
        })),
      h('form', {
        novalidate: true, autocomplete: 'off', onsubmit: function (event) {
          event.preventDefault();
          var bad = null;
          FIELDS.forEach(function (f) {
            var value = draft.details[f.id] = f.clean(document.getElementById(f.id).value);
            var problem = !value ? f.missing : f.pattern && !f.pattern.test(value) ? f.invalid : '';
            showError(f.id, problem);
            if (problem && !bad) bad = document.getElementById(f.id);
          });
          document.getElementById('selfie-error').hidden = draft.selfie !== null;
          if (!bad && draft.selfie === null) bad = document.querySelector('[name=selfie]');
          if (bad) bad.focus();
          else submit('new');
        }
      },
      FIELDS.map(function (f) {
        var wrong = problems.indexOf(f.id) !== -1;
        return h('div', { class: 'field' },
          h('label', { for: f.id }, f.label),
          f.hint && h('p', { class: 'hint', id: f.id + '-hint' }, f.hint),
          h('input', {
            id: f.id, type: 'text', maxlength: '80', value: draft.details[f.id], autocapitalize: 'characters',
            autocorrect: 'off', spellcheck: 'false', autocomplete: 'off', 'aria-invalid': wrong ? 'true' : null,
            'aria-describedby': (f.hint ? f.id + '-hint ' : '') + f.id + '-error',
            oninput: function (e) { draft.details[f.id] = e.target.value; showError(f.id, ''); }
          }),
          h('p', { class: 'error', id: f.id + '-error', hidden: !wrong },
            wrong ? 'This did not match government records. Check it for typos.' : ''));
      }),
      selfiePicker(),
      moreInfo(),
      h('p', { class: 'error', id: 'send-error', role: 'alert', hidden: true }),
      h('button', { type: 'submit', class: 'primary' }, 'Send for government review')),
      !correcting && button('Back', function () { draft = null; go('start'); })];
  }

  function moreInfo() {
    var wanted = (draft.problems || []).indexOf('moreInfo') !== -1;
    if (!wanted && !draft.moreInfo) return null;
    return h('div', { class: 'field' },
      h('label', { for: 'moreInfo' }, 'More information'),
      h('p', { class: 'hint' }, 'Staff need more to find you, such as a previous passport number or an old spelling of your name.'),
      h('textarea', { id: 'moreInfo', rows: '3', maxlength: '300', value: draft.moreInfo || '',
        oninput: function (e) { draft.moreInfo = e.target.value; } }));
  }

  function showError(id, text) {
    var error = document.getElementById(id + '-error');
    error.textContent = text;
    error.hidden = !text;
    if (text) document.getElementById(id).setAttribute('aria-invalid', 'true');
    else document.getElementById(id).removeAttribute('aria-invalid');
  }

  // Moving to a new phone from a backup QR code.
  async function useBackup(token) {
    var error = document.getElementById('scan-error');
    var result = await Credentials.checkId(token, await downloadFromGovernment('phone' + phone));
    if (!token || !result.ok) {
      error.textContent = token ? result.checks.find(function (c) { return !c.ok; }).problem
        : 'No remittance ID was found in that picture. Try a clearer one.';
      error.hidden = false;
      return;
    }
    if (!CONFIG.tieToPhone || result.id.phoneKey === await phoneKeyText()) {
      Store.set(key('id'), token);
      go('start');
      return;
    }
    restored = token;
    draft = { kind: 'move', details: null, selfie: null };
    render(true);
  }

  function restore() {
    var token = restored || (draft && draft.oldId);
    if (!token) {
      var other = Store.get('phone' + (3 - phone) + '.id', null);
      return [title('Use your backup QR code'),
        h('p', { class: 'lead' }, 'Choose a picture of the QR code you saved, or take a photo of it.'),
        h('div', { class: 'field' },
          h('label', { for: 'scan' }, 'Picture of your QR code'),
          h('input', { id: 'scan', type: 'file', accept: 'image/*', onchange: async function (e) {
            if (e.target.files[0]) useBackup(await Qr.read(e.target.files[0]));
          } }),
          h('p', { class: 'error', id: 'scan-error', role: 'alert', hidden: true })),
        other && h('div', { class: 'samples' }, h('p', {}, h('strong', {}, 'Demo shortcut')),
          button("Scan Phone " + (3 - phone) + "'s QR code", function () { useBackup(other); })),
        button('Back', function () { go('start'); })];
    }
    if (!draft) draft = { kind: 'move', details: null, selfie: null };
    var id = Credentials.read(token);
    return [title('Move your ID to this phone'),
      returnedMessage(),
      h('p', { class: 'lead' }, 'The government approves each new phone, so a copied QR code is no use to anyone else. Your remittance ID stays the same and your old phone stops working.'),
      detailList([['Name', id.name], ['Remittance ID', Credentials.formatId(id.remittanceId)]]),
      h('form', { novalidate: true, onsubmit: function (event) {
        event.preventDefault();
        document.getElementById('selfie-error').hidden = draft.selfie !== null;
        if (draft.selfie !== null) submit('move');
      } },
      selfiePicker(),
      moreInfo(),
      h('p', { class: 'error', id: 'send-error', role: 'alert', hidden: true }),
      h('button', { type: 'submit', class: 'primary' }, 'Ask to approve this phone')),
      !(draft.problems || []).length && button('Back', function () { draft = restored = null; go('start'); })];
  }

  function home(saved) {
    var id = saved.id;
    return [title('Ready to send money'),
      h('div', { class: 'idcard' },
        h('p', { class: 'small' }, 'Remittance ID'),
        h('p', { class: 'number' }, Credentials.formatId(id.remittanceId)),
        h('p', {}, id.name),
        h('p', { class: 'small' }, 'Valid until ' + longDate(id.expires))),
      button('Send money', function () { go('send'); }, true),
      button('Backup QR code', function () { go('backup'); }),
      h('details', {}, h('summary', {}, 'Checked on this phone just now'), checkList(saved.checks))];
  }

  function backup(id, token) {
    var image = Qr.draw(token);
    return [title('Backup QR code'),
      h('p', { class: 'lead' }, 'Save this in case you change phones. ' + (CONFIG.tieToPhone
        ? 'It cannot be used to send money by itself.' : 'Keep it private: anyone who has it can use your ID.')),
      h('img', { class: 'qr', src: image, alt: 'Backup QR code for remittance ID ' + Credentials.formatId(id.remittanceId) }),
      h('a', { class: 'primary', href: image, download: 'remittance-id-demo.png' }, 'Save QR code image'),
      button('Back', function () { go('start'); }),
      h('p', { class: 'note' }, 'It holds your name, remittance ID and expiry date. It does not hold your passport or OWIC number.')];
  }

  function send(id, token) {
    return [title('Send money'),
      h('p', { class: 'lead' }, 'From ' + id.name + ', ID ' + Credentials.formatId(id.remittanceId)),
      h('form', { novalidate: true, autocomplete: 'off', onsubmit: async function (event) {
        event.preventDefault();
        var typed = cleanNumber(document.getElementById('amount').value).replace(/[,¥]/g, '');
        var amount = /^\d+$/.test(typed) ? Number(typed) : 0;
        var recipient = cleanText(document.getElementById('recipient').value);
        var amountOk = amount >= CONFIG.minAmount && amount <= CONFIG.maxAmount;
        showError('amount', amountOk ? '' : 'Enter an amount from ' + yen(CONFIG.minAmount) + ' to ' + yen(CONFIG.maxAmount) + '.');
        showError('recipient', recipient ? '' : 'Enter the name of the person collecting the money.');
        if (!amountOk) return document.getElementById('amount').focus();
        if (!recipient) return document.getElementById('recipient').focus();
        var payment = { type: 'payment', serial: id.serial, amount: amount, recipient: recipient,
          oneTimeNumber: RemitterService.getOneTimeNumber() };
        location.href = RemitterService.link({
          id: token,
          payment: CONFIG.tieToPhone
            ? await Credentials.sign(payment, (await PhoneKey.get(phone)).privateKey) : Credentials.encode(payment)
        });
      } },
      h('div', { class: 'field' },
        h('label', { for: 'amount' }, 'Amount in yen'),
        h('input', { id: 'amount', type: 'text', inputmode: 'numeric', maxlength: '12', autocomplete: 'off',
          'aria-describedby': 'amount-error', oninput: function () { showError('amount', ''); } }),
        h('p', { class: 'error', id: 'amount-error', hidden: true })),
      h('div', { class: 'field' },
        h('label', { for: 'recipient' }, 'Recipient name'),
        h('p', { class: 'hint', id: 'recipient-hint' }, 'As on their identity card. The bank branch checks it when they collect the money.'),
        h('input', { id: 'recipient', type: 'text', maxlength: '80', autocomplete: 'off', spellcheck: 'false',
          'aria-describedby': 'recipient-hint recipient-error', oninput: function () { showError('recipient', ''); } }),
        h('p', { class: 'error', id: 'recipient-error', hidden: true })),
      h('button', { type: 'submit', class: 'primary' }, 'Continue to payment')),
      button('Back', function () { go('start'); })];
  }

  // Another tab changed something. Redraw only where nothing is being typed.
  Store.onChange(function () { if (view === 'start' && !draft) render(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) render(); });
  render();
})();
