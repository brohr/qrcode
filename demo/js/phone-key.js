// The secret key that ties an ID to one phone. The browser creates it, keeps it in its own
// database and will not hand out the secret half, not even to this app.
// The demo has two pretend phones, each with its own key.
var PhoneKey = (function () {
  'use strict';
  var DB = 'remittance-demo-phone-keys';
  function run(mode, action) {
    return new Promise(function (resolve, reject) {
      var opening = indexedDB.open(DB, 1);
      opening.onupgradeneeded = function () { opening.result.createObjectStore('keys'); };
      opening.onerror = function () { reject(opening.error); };
      opening.onsuccess = function () {
        var db = opening.result;
        var tx = db.transaction('keys', mode);
        var request = action(tx.objectStore('keys'));
        tx.oncomplete = function () { db.close(); resolve(request.result); };
        tx.onerror = tx.onabort = function () { db.close(); reject(tx.error); };
      };
    });
  }
  async function get(phone) {
    var pair = await run('readonly', function (s) { return s.get(phone); });
    if (pair) return pair;
    pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    await run('readwrite', function (s) { return s.put(pair, phone); });
    return pair;
  }
  function clear() { return run('readwrite', function (s) { return s.clear(); }); }
  return { get: get, clear: clear };
})();
