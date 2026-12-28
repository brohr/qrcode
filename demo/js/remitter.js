// The stand-in payment page. It trusts nothing from the app and runs its own checks.
(function () {
  'use strict';
  var app = document.getElementById('app');
  var drawing = 0;

  async function render() {
    var turn = ++drawing;
    var hash = location.hash;
    var content;
    if (hash.indexOf('#request=') === 0) content = await request(Credentials.read(hash.slice(9)));
    else if (hash.indexOf('#receipt=') === 0) content = receipt(hash.slice(9));
    else content = payments();
    if (turn !== drawing) return;
    app.replaceChildren.apply(app, content.filter(Boolean));
  }

  async function request(sent) {
    var result = await RemitterService.check(sent);
    if (!result.ok) {
      return [h('h1', {}, 'Payment refused'),
        h('p', { class: 'alert', role: 'alert' }, 'No money was taken.'),
        h('h2', {}, 'What we checked'), checkList(result.checks),
        h('a', { class: 'primary', href: 'worker.html' }, "Back to the worker's app"),
        h('a', { class: 'button', href: './' }, 'Back to the start')];
    }
    var pay = h('button', { type: 'button', class: 'primary', onclick: async function () {
      pay.disabled = true;
      var payment = await RemitterService.pay(sent);
      if (!payment) return render();
      history.replaceState(null, '', '#receipt=' + payment.number);
      render();
      window.scrollTo(0, 0);
    } }, 'Pay ' + yen(result.details.amount) + ' (pretend)');
    return [h('h1', {}, 'Confirm your payment'),
      h('p', { class: 'total' }, yen(result.details.amount)),
      detailList([['Sender', result.id.name], ['Remittance ID', Credentials.formatId(result.id.remittanceId)],
        ['Recipient', result.details.recipient]]),
      h('h2', {}, 'What we checked'), checkList(result.checks),
      pay,
      h('p', { class: 'note' }, 'No card or bank details are asked for, and no money moves.')];
  }

  function receipt(number) {
    var p = Store.get('remitter.payments', []).find(function (x) { return x.number === number; });
    if (!p) return payments();
    return [h('h1', {}, 'Payment complete (pretend)'),
      h('p', { class: 'total' }, yen(p.amount)),
      h('h2', {}, 'Sent to the Myanmar bank with the money'),
      detailList([['Remittance ID', Credentials.formatId(p.remittanceId)], ['Sender', p.sender], ['Recipient', p.recipient],
        ['Payment number', p.number], ['Paid', shortTime(p.paidAt)]]),
      h('p', { class: 'note' }, 'Next, the recipient visits a bank branch, which checks their identity and pays them. What the branch needs to see is still to be confirmed.'),
      h('a', { class: 'primary', href: 'worker.html' }, "Back to the worker's app"),
      h('a', { class: 'button', href: 'remitter.html' }, 'See all payments')];
  }

  function payments() {
    var list = Store.get('remitter.payments', []);
    var answer = h('p', { class: 'hint', role: 'status' });
    return [h('h1', {}, 'Payments received'),
      list.length ? h('ul', { class: 'payments' }, list.map(function (p) {
        return h('li', {}, h('a', { href: '#receipt=' + p.number }, yen(p.amount) + ' to ' + p.recipient),
          h('span', {}, 'From ' + p.sender + ', ID ' + Credentials.formatId(p.remittanceId)));
      })) : h('p', { class: 'lead' }, "None yet. Payments start in the worker's app."),
      h('form', { novalidate: true, autocomplete: 'off', onsubmit: function (e) {
        e.preventDefault();
        var typed = cleanNumber(document.getElementById('typed').value).replace(/-/g, '');
        var ok = Credentials.isRemittanceId(typed);
        answer.className = ok ? 'good' : 'error';
        answer.textContent = ok
          ? 'No typo found. This does not prove the ID was issued: only the signature does.'
          : 'This ID has a typo. Check each digit.';
      } },
      h('h2', {}, 'Check a typed remittance ID'),
      h('div', { class: 'field' }, h('label', { for: 'typed' }, 'Remittance ID'),
        h('input', { id: 'typed', type: 'text', inputmode: 'numeric', maxlength: '20', autocomplete: 'off' }), answer),
      h('button', { type: 'submit' }, 'Check for typos'))];
  }

  window.addEventListener('hashchange', render);
  render();
})();
