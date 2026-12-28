// The part of the government system that the worker app can reach: hand in a request and
// ask how it is going. It never returns resident records or which value was expected.
var GovernmentInbox = (function () {
  'use strict';
  function all() { return Store.get('government.requests', []); }
  function save(list) { Store.set('government.requests', list); }
  function isOnline() { return !Store.get('government.offline', false); }

  // request: { phoneKey, phoneKeyMethod, phoneId, kind: 'new' | 'move', details, oldId, selfie, moreInfo }
  // Pass the id of a returned request to correct it.
  function submit(request, id) {
    if (!isOnline()) throw new Error('offline');
    var list = all();
    var existing = list.find(function (r) { return r.id === id && r.phoneId === request.phoneId; });
    var locked = list.some(function (r) { return r.phoneId === request.phoneId && r.status === 'locked'; });
    if (locked) throw new Error('locked');
    if (existing && existing.status === 'returned') {
      Object.assign(existing, request, { status: 'pending', problems: [], sentAt: Date.now() });
    } else {
      existing = Object.assign({ id: Credentials.randomId(9), returns: 0, problems: [] }, request,
        { status: 'pending', sentAt: Date.now() });
      list.push(existing);
    }
    save(list);
    return existing.id;
  }
  function status(id) {
    var r = all().find(function (x) { return x.id === id; });
    return r ? { status: r.status, problems: r.problems, triesLeft: CONFIG.maxReturns - r.returns, issued: r.issued || null } : null;
  }
  return { all: all, save: save, submit: submit, status: status, isOnline: isOnline };
})();
