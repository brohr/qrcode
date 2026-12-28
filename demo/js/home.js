// The start page: explains the demo, resets it, and runs the "try to cheat" examples.
(function () {
  'use strict';
  var app = document.getElementById('app');

  // An invented worker with an ID signed by the throwaway demo key, separate from your own.
  async function sampleWorker(expires, signingKey) {
    var keys = await Credentials.newKeyPair();
    var signer = signingKey || await Credentials.importPrivateJwk(DEMO_SIGNING_KEYS['demo-key-1']);
    var data = { type: 'remittance-id', key: 'demo-key-1', remittanceId: Credentials.newRemittanceId(),
      serial: Credentials.randomId(8), name: 'SAMPLE KYAW KYAW', expires: expires };
    if (CONFIG.tieToPhone) {
      data.phoneKey = await Credentials.exportPhoneKey(keys.publicKey);
      data.phoneKeyMethod = Credentials.CURRENT_METHOD;
    }
    return { keys: keys, serial: data.serial, id: await Credentials.sign(data, signer) };
  }
  async function payment(worker, phoneKeys) {
    var details = { type: 'payment', serial: worker.serial, amount: 30000, recipient: 'SAMPLE RECIPIENT',
      oneTimeNumber: RemitterService.getOneTimeNumber() };
    return Credentials.sign(details, (phoneKeys || worker.keys).privateKey);
  }
  function year(offset) { return new Date().getUTCFullYear() + offset + '-06-30'; }

  var CHEATS = [
    ['Use an ID the government never signed', async function () {
      var fake = await Credentials.newKeyPair();
      var w = await sampleWorker(year(2), fake.privateKey);
      return { id: w.id, payment: await payment(w) };
    }],
    ['Relabel an ID so its signature is not checked', async function () {
      var w = await sampleWorker(year(2));
      var relabelled = Object.assign(Credentials.read(w.id), { method: 'none' });
      return { id: Credentials.encode(relabelled) + '.', payment: await payment(w) };
    }],
    CONFIG.tieToPhone && ['Pay with a stolen QR code from another phone', async function () {
      var w = await sampleWorker(year(2));
      var thief = await sampleWorker(year(2));
      return { id: w.id, payment: await payment(w, thief.keys) };
    }],
    CONFIG.tieToPhone && ['Change the amount after the phone signed it', async function () {
      var w = await sampleWorker(year(2));
      var parts = (await payment(w)).split('.');
      var changed = Object.assign(Credentials.read(parts[0]), { amount: 900000 });
      return { id: w.id, payment: Credentials.encode(changed) + '.' + parts[1] };
    }],
    ['Send the same payment request twice', async function () {
      var w = await sampleWorker(year(2));
      var request = { id: w.id, payment: await payment(w) };
      await RemitterService.pay(request);
      return request;
    }],
    ['Use an expired ID', async function () {
      var w = await sampleWorker(year(-1));
      return { id: w.id, payment: await payment(w) };
    }]
  ].filter(Boolean);

  var done = h('p', { class: 'good', role: 'status' });
  app.replaceChildren(
    h('h1', {}, 'Remittance ID demo'),
    h('p', { class: 'lead' }, 'A worker in Japan gets an ID signed by the Myanmar government, then uses it to send money home.'),
    h('ol', { class: 'steps' },
      h('li', {}, h('a', { href: 'worker.html' }, "Worker's app"), h('p', {}, 'Pick a sample person and apply for an ID.')),
      h('li', {}, h('a', { href: 'government.html' }, 'Government review'), h('p', {}, 'Compare the request with resident records. Approve it, or return it for correction.')),
      h('li', {}, h('a', { href: 'worker.html' }, "Worker's app again"), h('p', {}, 'The signed ID has arrived. Enter an amount and a recipient.')),
      h('li', {}, h('a', { href: 'remitter.html' }, 'Remitter'), h('p', {}, 'The payment page checks everything itself before taking money. It stands in for SBI or Queen Bee.'))),
    h('h2', {}, 'Try to cheat'),
    h('p', {}, 'Each one sends the remitter a bad payment request from an invented worker. All should be refused.'),
    h('div', { class: 'stack' }, CHEATS.map(function (c) {
      return h('button', { type: 'button', onclick: async function () { location.href = RemitterService.link(await c[1]()); } }, c[0]);
    })),
    h('h2', {}, 'About this demo'),
    h('p', {}, 'Everything stays in this browser and nothing is sent anywhere, so all sides must be opened in the same browser. The signatures are real, but the signing key is public and worthless.'),
    h('div', { class: 'stack' }, h('button', { type: 'button', onclick: async function () {
      Store.clear();
      await PhoneKey.clear();
      done.textContent = 'Cleared. The demo is back to the beginning.';
    } }, 'Clear everything and start again'), done));
})();
