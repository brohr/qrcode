// The government's review page: look up the person, approve and sign, or return.
(function () {
  'use strict';
  var app = document.getElementById('app');
  var tab = 'requests';
  var selected = null;
  var pickedByStaff = false;
  var flagged = {};       // parts ticked for the worker to correct
  var photoOk = false;
  var foundByHand = false;
  var busy = false;
  var drawing = 0;
  var FIELDS = [['name', 'Name'], ['father', "Father's name"], ['passport', 'Passport number'], ['owic', 'OWIC number']];
  var STATUS = { pending: 'Waiting', returned: 'Returned to worker', approved: 'Approved', locked: 'Locked' };

  function registry() { return Store.get('government.issued', []); }
  function currentKey() { return Store.get('government.key', 'demo-key-1'); }
  function same(a, b) { return cleanText(String(a)).toUpperCase() === cleanText(String(b)).toUpperCase(); }
  function button(text, onclick, attrs) { return h('button', Object.assign({ type: 'button', onclick: onclick }, attrs), text); }

  async function signRecord(data) {
    var name = currentKey();
    return Credentials.sign(Object.assign(data, { key: name }), await Credentials.importPrivateJwk(DEMO_SIGNING_KEYS[name]));
  }
  async function publishCancelled(serial) {
    var cancelled = Store.get('government.cancelled', []);
    if (serial && cancelled.indexOf(serial) === -1) cancelled.push(serial);
    Store.set('government.cancelled', cancelled);
    var number = Store.get('government.listNumber', 0) + 1;
    Store.set('government.listNumber', number);
    var list = await signRecord({ type: 'cancelled-list', number: number, date: new Date().toISOString(), cancelled: cancelled });
    Store.set('government.published', Object.assign(Store.get('government.published', {}), { list: list }));
  }

  function publicJwk(name) {
    var k = DEMO_SIGNING_KEYS[name];
    return { kty: k.kty, crv: k.crv, x: k.x, y: k.y };
  }
  function publicKeys() {
    return Object.assign({}, GOVERNMENT_PUBLIC_KEYS,
      { 'demo-key-2': { method: Credentials.CURRENT_METHOD, publicKey: publicJwk('demo-key-2') } });
  }

  // Finds who a request is about, and says what matches.
  async function lookUp(request) {
    if (request.kind === 'move') {
      var old = await Credentials.openGovernment(request.oldId, 'remittance-id', publicKeys());
      var holder = old && registry().find(function (r) { return r.remittanceId === old.remittanceId; });
      var current = Boolean(holder && !holder.cancelled && holder.serial === old.serial);
      return { person: holder ? holder.person : null, holder: holder, matches: current,
        problem: current ? null : 'This backup code belongs to an ID that is not active. It may have been cancelled or moved.' };
    }
    var records;
    try { records = await ResidentRecords.find({ owic: request.details.owic, passport: request.details.passport }); }
    catch (e) { return { unavailable: true, person: null, matches: false }; }
    var score = function (r) { return FIELDS.filter(function (f) { return same(r[f[0]], request.details[f[0]]); }).length; };
    var person = records.slice().sort(function (a, b) { return score(b) - score(a); })[0] || null;
    return {
      person: person, matches: Boolean(person && score(person) === FIELDS.length),
      holder: person && registry().find(function (r) { return r.person.owic === person.owic; }),
      problem: person ? null : 'No resident has this OWIC or passport number.'
    };
  }

  async function approve(request, found) {
    if (busy) return;
    busy = true;
    try {
      // By hand: staff confirmed the typed details themselves, so those are what is signed.
      var person = found.person || Object.assign({ photo: null }, request.details);
      var issued = registry();
      var entry = issued.find(function (r) { return r.person.owic === person.owic; });
      var oldSerial = entry && entry.serial;
      var id = entry && entry.remittanceId;
      while (!id || (!entry && issued.some(function (r) { return r.remittanceId === id; }))) id = Credentials.newRemittanceId();
      var expires = new Date();
      expires.setUTCFullYear(expires.getUTCFullYear() + CONFIG.validYears);
      var data = { type: 'remittance-id', remittanceId: id, serial: Credentials.randomId(8),
        name: person.name, expires: expires.toISOString().slice(0, 10) };
      if (CONFIG.tieToPhone) Object.assign(data, { phoneKey: request.phoneKey, phoneKeyMethod: request.phoneKeyMethod });
      var token = await signRecord(data);

      if (!entry) { entry = { remittanceId: id }; issued.push(entry); }
      Object.assign(entry, { serial: data.serial, person: person, expires: data.expires, cancelled: false, selfie: request.selfie });
      if (oldSerial) await publishCancelled(oldSerial);
      Store.set('government.issued', issued);
      update(request.id, { status: 'approved', issued: token, problems: [] });
      pickedByStaff = false;
    } finally { busy = false; }
    render();
  }
  function update(id, changes) {
    var list = GovernmentInbox.all();
    Object.assign(list.find(function (r) { return r.id === id; }), changes);
    GovernmentInbox.save(list);
  }
  function sendBack(request) {
    var problems = Object.keys(flagged).filter(function (k) { return flagged[k]; });
    if (!problems.length) return;
    var returns = request.returns + 1;
    update(request.id, { status: returns >= CONFIG.maxReturns ? 'locked' : 'returned', returns: returns, problems: problems });
    pickedByStaff = false;
    render();
  }

  function select(id) {
    selected = id;
    pickedByStaff = true;
    flagged = {};
    photoOk = foundByHand = false;
    render();
  }

  async function render() {
    var turn = ++drawing;
    if (!Store.get('government.published', {}).list) await publishCancelled(null);
    var content = tab === 'requests' ? await requests() : tab === 'issued' ? issuedIds() : tab === 'records' ? records() : settings();
    if (turn !== drawing) return;
    var waiting = GovernmentInbox.all().filter(function (r) { return r.status === 'pending'; }).length;
    var tabs = [['requests', 'Requests' + (waiting ? ' (' + waiting + ')' : '')], ['issued', 'Issued IDs'],
      ['records', 'Mock resident records'], ['settings', 'Demo controls']];
    app.replaceChildren(
      h('h1', {}, 'Remittance ID review'),
      h('div', { class: 'tabs' }, tabs.map(function (t) {
        return button(t[1], function () { tab = t[0]; render(); }, { 'aria-pressed': String(tab === t[0]) });
      })),
      GovernmentInbox.isOnline() ? '' : h('p', { class: 'alert' }, 'The government system is set to offline in Demo controls. New requests and downloads are paused. Payments still work.'),
      content);
  }

  async function requests() {
    var list = GovernmentInbox.all().slice().sort(function (a, b) {
      return (b.status === 'pending') - (a.status === 'pending') || b.sentAt - a.sentAt;
    });
    if (!list.length) {
      return h('div', { class: 'empty' }, h('h2', {}, 'No requests yet'),
        h('p', {}, "Send one from the worker's app and it will appear here."),
        h('a', { class: 'primary', href: 'worker.html' }, "Open the worker's app"));
    }
    if (!list.some(function (r) { return r.id === selected; })) { selected = list[0].id; flagged = {}; photoOk = foundByHand = false; }
    var request = list.find(function (r) { return r.id === selected; });
    return h('div', { class: 'split' },
      h('ul', { class: 'queue' }, list.map(function (r) {
        var item = button('', function () { select(r.id); }, { 'aria-pressed': String(r.id === selected) });
        item.append(
          h('strong', {}, r.kind === 'move' ? (Credentials.read(r.oldId) || {}).name || 'Unknown' : r.details.name),
          h('span', {}, (r.kind === 'move' ? 'New phone' : 'New ID') + ', ' + shortTime(r.sentAt)),
          h('span', { class: 'status ' + r.status }, STATUS[r.status]));
        return h('li', {}, item);
      })),
      await detail(request));
  }

  async function detail(request) {
    var found = await lookUp(request);
    var open = request.status === 'pending';
    var moving = request.kind === 'move';
    var approveButton = button('Approve and sign', function () { approve(request, found); }, { class: 'primary' });
    var returnButton = button('Return to worker', function () { sendBack(request); });
    function refresh() {
      approveButton.disabled = !(photoOk && (found.matches || (found.unavailable && foundByHand)));
      returnButton.disabled = !Object.keys(flagged).some(function (k) { return flagged[k]; });
    }
    function flag(id, label) {
      return h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: Boolean(flagged[id]),
        onchange: function (e) { flagged[id] = e.target.checked; refresh(); } }), h('span', {}, label));
    }
    refresh();

    var compare = moving
      ? detailList([['Name', found.person ? found.person.name : 'Unknown'],
        ['Remittance ID', Credentials.formatId((Credentials.read(request.oldId) || {}).remittanceId || '')]])
      : h('div', { class: 'scroll' }, h('table', {},
        h('thead', {}, h('tr', {}, ['', 'Worker entered', 'Resident record', ''].map(function (t, i) {
          return h('th', { scope: 'col' }, i === 3 ? h('span', { class: 'sr' }, 'Result') : t);
        }))),
        h('tbody', {}, FIELDS.map(function (f) {
          var ok = found.person && same(found.person[f[0]], request.details[f[0]]);
          return h('tr', { class: ok || !found.person ? null : 'mismatch' }, h('th', { scope: 'row' }, f[1]),
            h('td', {}, request.details[f[0]]), h('td', {}, found.person ? found.person[f[0]] : 'Not found'),
            h('td', {}, found.person ? (ok ? 'Match' : 'Different') : ''));
        }))));
    var photoOnFile = found.person && found.person.photo !== null ? face(found.person.photo) : null;

    return h('section', { class: 'detail' },
      h('h2', {}, moving ? 'Move an ID to a new phone' : 'New remittance ID'),
      found.problem && open && h('p', { class: 'alert' }, found.problem),
      found.unavailable && h('p', { class: 'alert' }, "Resident records can't be reached. Look this person up by hand."),
      compare,
      request.moreInfo && detailList([['More information from the worker', request.moreInfo]]),
      h('div', { class: 'photos' },
        h('figure', {}, face(request.selfie, true), h('figcaption', {}, 'Selfie with passport')),
        h('figure', {}, photoOnFile || h('div', { class: 'face none' }, 'None'), h('figcaption', {}, 'Photo on record'))),
      !open && h('p', { class: 'outcome' }, request.status === 'approved' ? 'Approved and signed.'
        : request.status === 'locked' ? 'Locked after ' + request.returns + ' returns.' : 'Returned to the worker to correct.'),
      request.status === 'locked' && button('Allow another try', function () {
        update(request.id, { status: 'returned', returns: CONFIG.maxReturns - 1 });
        render();
      }),
      request.status === 'approved' && h('a', { href: 'worker.html', class: 'primary' }, "Back to the worker's app"),
      open && h('div', { class: 'decide' },
        h('div', {}, h('h3', {}, 'Approve'),
          found.holder && !moving && h('p', { class: 'hint' }, 'This person already has an ID. Approving keeps the same remittance ID and cancels their old phone.'),
          !moving && !found.matches && !found.unavailable && h('p', { class: 'hint' }, 'All four details must match before this can be approved.'),
          moving && found.matches && h('p', { class: 'hint' }, 'The remittance ID stays the same and the old phone is cancelled.'),
          found.unavailable && h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: foundByHand,
            onchange: function (e) { foundByHand = e.target.checked; refresh(); } }), h('span', {}, 'I looked this person up by hand and all details match')),
          h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: photoOk,
            onchange: function (e) { photoOk = e.target.checked; refresh(); } }), h('span', {}, 'The selfie shows the right person and passport')),
          approveButton),
        h('div', {}, h('h3', {}, 'Return for correction'),
          h('p', { class: 'hint' }, 'The worker sees which parts to check, never the correct value. Return ' + (request.returns + 1) + ' of ' + CONFIG.maxReturns + '.'),
          moving ? null : FIELDS.map(function (f) { return flag(f[0], f[1]); }),
          flag('selfie', 'Selfie'), flag('moreInfo', 'Ask for more information'),
          returnButton)));
  }

  function table(heads, rows) {
    return h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, heads.map(function (t) { return h('th', { scope: 'col' }, t); }))),
      h('tbody', {}, rows.map(function (r) { return h('tr', {}, r.map(function (c) { return h('td', {}, c); })); }))));
  }

  function issuedIds() {
    var list = registry();
    if (!list.length) return h('div', { class: 'empty' }, h('h2', {}, 'No IDs issued yet'), h('p', {}, 'Approved requests are listed here.'));
    return table(['Remittance ID', 'Name', 'Valid until', 'Status', ''], list.map(function (r) {
      return [Credentials.formatId(r.remittanceId), r.person.name, longDate(r.expires), r.cancelled ? 'Cancelled' : 'Active',
        r.cancelled ? '' : button('Cancel ID', async function () {
          await publishCancelled(r.serial);
          var now = registry();
          now.find(function (x) { return x.serial === r.serial; }).cancelled = true;
          Store.set('government.issued', now);
          render();
        })];
    }));
  }

  function records() {
    return h('div', {}, h('p', { class: 'lead' }, 'Invented people. A real resident database would connect here instead.'),
      table(['Photo', 'Name', "Father's name", 'Passport number', 'OWIC number'], MOCK_RESIDENTS.map(function (r) {
        return [face(r.photo), r.name, r.father, r.passport, r.owic];
      })));
  }

  function settings() {
    var replaced = currentKey() === 'demo-key-2';
    return h('div', { class: 'controls' },
      h('section', {}, h('h2', {}, 'Government system'),
        h('p', {}, 'Take it offline to see that approved workers can still pay.'),
        button(GovernmentInbox.isOnline() ? 'Take offline' : 'Bring back online', function () {
          Store.set('government.offline', GovernmentInbox.isOnline());
          render();
        })),
      h('section', {}, h('h2', {}, 'Signing key'),
        h('p', {}, replaced ? 'New IDs are signed with the replacement key. IDs signed with the first key still work.'
          : 'Switch to a replacement key. The app and the remitter accept it because the first key signs for it.'),
        button(replaced ? 'Replacement key in use' : 'Switch to replacement key', async function () {
          var notice = await signRecord({ type: 'new-key', newKey: 'demo-key-2',
            newKeyMethod: Credentials.CURRENT_METHOD, publicKey: publicJwk('demo-key-2') });
          Store.set('government.published', Object.assign(Store.get('government.published', {}), { keyNotice: notice }));
          Store.set('government.key', 'demo-key-2');
          await publishCancelled(null);
          render();
        }, { disabled: replaced })));
  }

  // When a new request arrives, show it unless staff are in the middle of another one.
  Store.onChange(function () {
    var shown = GovernmentInbox.all().find(function (r) { return r.id === selected; });
    if (shown && shown.status !== 'pending' && !pickedByStaff) selected = null;
    render();
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) render(); });
  render();
})();
