// Settings for the whole demo.
var CONFIG = {
  // true: a remittance ID works only on the phone it was approved for, and each payment
  // is signed by that phone. false: anyone holding the QR code can restore the ID at once
  // and pay with it. Start the demo again after changing this.
  tieToPhone: true,

  validYears: 2,             // how long an approved ID lasts
  maxReturns: 3,             // times a request can be returned before that phone is locked
  oneTimeNumberMinutes: 15,  // how long the remitter waits for a payment to be completed
  minAmount: 1000,           // yen, demo limits only
  maxAmount: 1000000
};
