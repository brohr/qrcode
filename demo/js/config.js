// Settings for the whole demo.
var CONFIG = {
  // Part of the agreed workflow: an ID works only on the phone it was approved for, and
  // that phone signs each payment. Keep this true. With false, any copy of the QR code can
  // pay, which is only useful for showing why the key matters.
  tieToPhone: true,

  validYears: 2,             // how long an approved ID lasts
  maxReturns: 3,             // times a request can be returned before that phone is locked
  oneTimeNumberMinutes: 15,  // how long the remitter waits for a payment to be completed
  minAmount: 1000,           // yen, demo limits only
  maxAmount: 1000000
};
