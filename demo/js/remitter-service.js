// The part of the remitter's system that the worker app can reach: get a one-time number.
// The remitter remembers each number it gives out and accepts it for one payment only.
var RemitterService = (function () {
  'use strict';
  function numbers() { return Store.get('remitter.numbers', {}); }
  function getOneTimeNumber() {
    var list = numbers();
    var number = Credentials.randomId(12);
    list[number] = { givenAt: Date.now(), used: false };
    Store.set('remitter.numbers', list);
    return number;
  }
  function checkNumber(number) {
    var list = numbers();
    var n = Object.prototype.hasOwnProperty.call(list, number) ? list[number] : null;
    var fresh = Boolean(n && Date.now() - n.givenAt < CONFIG.oneTimeNumberMinutes * 60000);
    return {
      id: 'number', ok: Boolean(fresh && !n.used), label: 'The one-time number is new',
      problem: n && n.used ? 'This payment request was already used.'
        : n ? 'This payment request is too old. Start again from the app.'
          : 'This payment request does not carry a one-time number we gave out.'
    };
  }
  function useNumber(number) {
    var list = numbers();
    list[number].used = true;
    Store.set('remitter.numbers', list);
  }

  // Everything the remitter checks before taking money. A request is { id, payment }.
  async function check(request) {
    var downloads = await downloadFromGovernment('remitter');
    var result = await Credentials.checkId(request && request.id, downloads);
    var details = null;
    if (result.id) {
      var payment = await Credentials.checkPayment(request.payment, result.id);
      details = payment.details;
      result.checks.push(payment.check);
      if (details) result.checks.push(checkNumber(details.oneTimeNumber));
    }
    return {
      ok: Boolean(details) && result.checks.every(function (c) { return c.ok; }),
      id: result.id, details: details, checks: result.checks
    };
  }

  // Checks again, then uses up the number and records the payment.
  async function pay(request) {
    var result = await check(request);
    if (!result.ok || !checkNumber(result.details.oneTimeNumber).ok) return null;
    useNumber(result.details.oneTimeNumber);
    var payment = {
      number: 'DEMO-' + Credentials.newRemittanceId().slice(0, 8), paidAt: Date.now(),
      remittanceId: result.id.remittanceId, sender: result.id.name,
      recipient: result.details.recipient, amount: result.details.amount
    };
    Store.set('remitter.payments', [payment].concat(Store.get('remitter.payments', [])));
    return payment;
  }
  function link(request) { return 'remitter.html#request=' + Credentials.encode(request); }
  return { getOneTimeNumber: getOneTimeNumber, check: check, pay: pay, link: link };
})();
