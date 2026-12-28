// Signing and checking. The worker app and the remitter each run these checks themselves,
// using a public key they already hold, so neither has to contact the government.
//
// A signed record is "<data>.<signature>": base64url JSON, then a base64url ECDSA P-256
// signature (SHA-256, 64-byte r||s form) over the exact characters of <data>.
var Credentials = (function () {
  'use strict';
  var ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
  var SIGN = { name: 'ECDSA', hash: 'SHA-256' };
  var utf8 = function (text) { return new TextEncoder().encode(text); };

  function toBase64Url(bytes) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(bytes)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromBase64Url(text) {
    var raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, function (c) { return c.charCodeAt(0); });
  }
  function randomId(bytes) { return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes))); }

  function encode(data) { return toBase64Url(utf8(JSON.stringify(data))); }
  // Reads the contents WITHOUT checking the signature.
  function read(token) {
    try {
      var data = JSON.parse(new TextDecoder().decode(fromBase64Url(String(token).split('.')[0])));
      return data && typeof data === 'object' ? data : null;
    } catch (e) { return null; }
  }
  async function sign(data, privateKey) {
    var body = encode(data);
    return body + '.' + toBase64Url(await crypto.subtle.sign(SIGN, privateKey, utf8(body)));
  }
  // Returns the contents if the signature is valid, otherwise null.
  async function open(token, publicKey) {
    try {
      var parts = String(token).split('.');
      if (parts.length !== 2) return null;
      var ok = await crypto.subtle.verify(SIGN, publicKey, fromBase64Url(parts[1]), utf8(parts[0]));
      return ok ? read(token) : null;
    } catch (e) { return null; }
  }

  function importPublicJwk(jwk) { return crypto.subtle.importKey('jwk', jwk, ECDSA, true, ['verify']); }
  function importPrivateJwk(jwk) { return crypto.subtle.importKey('jwk', jwk, ECDSA, false, ['sign']); }
  function importPhoneKey(text) { return crypto.subtle.importKey('raw', fromBase64Url(text), ECDSA, true, ['verify']); }
  async function exportPhoneKey(publicKey) { return toBase64Url(await crypto.subtle.exportKey('raw', publicKey)); }

  // Opens a record signed by the government. `keys` maps key names to public JWKs.
  async function openGovernment(token, type, keys) {
    var claimed = read(token);
    if (!claimed || claimed.type !== type || !Object.prototype.hasOwnProperty.call(keys, claimed.key)) return null;
    return open(token, await importPublicJwk(keys[claimed.key]));
  }

  // Remittance IDs are 10 random digits plus 2 check digits (ISO 7064 MOD 97-10),
  // which catch any single wrong digit and any two neighbouring digits swapped.
  function newRemittanceId() {
    var digits = '';
    while (digits.length < 10) {
      var n = crypto.getRandomValues(new Uint8Array(1))[0];
      if (n < 250 && (digits || n % 10)) digits += n % 10;
    }
    return digits + String(98 - Number(digits + '00') % 97).padStart(2, '0');
  }
  function isRemittanceId(id) { return /^\d{12}$/.test(id) && Number(id) % 97 === 1; }
  function formatId(id) { return String(id).replace(/(\d{4})(?=\d)/g, '$1 '); }

  // What the app and the remitter download each day: cancelled IDs, and any replacement
  // key. Both are signed by the government, and an older list never replaces a newer one.
  async function acceptDownloads(saved, published) {
    var next = { list: saved.list || null, keyNotice: saved.keyNotice || null };
    var keys = await trustedKeys(next);
    if (published.keyNotice && await openGovernment(published.keyNotice, 'new-key', GOVERNMENT_PUBLIC_KEYS)) {
      next.keyNotice = published.keyNotice;
      keys = await trustedKeys(next);
    }
    var list = published.list && await openGovernment(published.list, 'cancelled-list', keys);
    var current = next.list && read(next.list);
    if (list && (!current || list.number >= current.number)) next.list = published.list;
    return next;
  }
  // A replacement key is trusted only if a key the software was shipped with signed for it.
  async function trustedKeys(downloads) {
    var keys = Object.assign({}, GOVERNMENT_PUBLIC_KEYS);
    var notice = downloads.keyNotice && await openGovernment(downloads.keyNotice, 'new-key', GOVERNMENT_PUBLIC_KEYS);
    if (notice) keys[notice.newKey] = notice.publicKey;
    return keys;
  }

  // Each check is { id, ok, label, problem }. Stops being useful after a bad signature,
  // so nothing in an unsigned ID is reported as if it were true.
  async function checkId(token, downloads) {
    var id = token && await openGovernment(token, 'remittance-id', await trustedKeys(downloads));
    var checks = [{
      id: 'signature', ok: Boolean(id && isRemittanceId(id.remittanceId)),
      label: 'The Myanmar government signed this ID',
      problem: 'This ID was not signed by the Myanmar government.'
    }];
    if (!checks[0].ok) return { ok: false, id: null, checks: checks };
    var list = downloads.list ? read(downloads.list) : { cancelled: [] };
    checks.push({
      id: 'expiry', ok: new Date(id.expires + 'T23:59:59Z') >= new Date(),
      label: 'The ID has not expired', problem: 'This ID has expired.'
    }, {
      id: 'cancelled', ok: list.cancelled.indexOf(id.serial) === -1,
      label: 'The ID is not on the cancelled list',
      problem: 'This ID has been cancelled or moved to another phone.'
    });
    return { ok: checks.every(function (c) { return c.ok; }), id: id, checks: checks };
  }

  // Checks the payment details against the phone named in the (already checked) ID.
  async function checkPayment(paymentToken, id) {
    var details;
    if (CONFIG.tieToPhone) {
      try { details = id.phoneKey && await open(paymentToken, await importPhoneKey(id.phoneKey)); } catch (e) { details = null; }
    } else {
      details = read(paymentToken);
    }
    var ok = Boolean(details && details.type === 'payment' && details.serial === id.serial &&
      Number.isInteger(details.amount) && details.amount >= CONFIG.minAmount && details.amount <= CONFIG.maxAmount &&
      typeof details.recipient === 'string' && details.recipient);
    return {
      details: ok ? details : null,
      check: {
        id: 'phone', ok: ok,
        label: CONFIG.tieToPhone ? 'The approved phone signed this amount and recipient' : 'The payment details are complete',
        problem: CONFIG.tieToPhone
          ? 'The payment was not signed by the approved phone, or it was changed after signing.'
          : 'The payment details are missing or outside the limits.'
      }
    };
  }

  return {
    encode: encode, read: read, sign: sign, openGovernment: openGovernment, randomId: randomId,
    importPrivateJwk: importPrivateJwk, exportPhoneKey: exportPhoneKey,
    newRemittanceId: newRemittanceId, isRemittanceId: isRemittanceId, formatId: formatId,
    acceptDownloads: acceptDownloads, trustedKeys: trustedKeys, checkId: checkId, checkPayment: checkPayment
  };
})();
