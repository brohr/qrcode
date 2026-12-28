# Remittance ID demo

A worker applies for a remittance ID, the government reviews and signs it, and a remitter
checks that signature itself before taking a payment. Everything runs in one browser with
invented people. There is no server, and nothing is a real government, SBI or Queen Bee service.

## Who does what

| Page | Stands in for | Code |
| --- | --- | --- |
| `worker.html` | The worker's app, on two pretend phones | `js/worker.js`, `js/phone-key.js` |
| `government.html` | The government's review page | `js/government.js`, `js/government-inbox.js` |
| `remitter.html` | SBI or Queen Bee | `js/remitter.js`, `js/remitter-service.js` |

`js/credentials.js` holds the checks that both the app and the remitter run. Each party keeps
its own data under its own name in browser storage, and only signed records pass between them.

## Connecting real resident records

Replace the body of `ResidentRecords.find()` in `js/residents.js`. The file describes what it
receives and must return. If it fails, the page asks staff to look the person up by hand.

## What is signed

- **By the government:** remittance ID, name, expiry date, a serial number for cancelling, and
  the phone's public key with its signing method. Not the passport or OWIC number.
- **By the phone:** amount, recipient, the ID's serial number and the remitter's one-time number.
- **Also by the government:** the list of cancelled serial numbers, and any replacement key.

Every signed record carries a `method` label, inside the signed part. The only method today is
`ECDSA-P256-SHA256`. The checker keeps its own list of accepted methods (`METHODS` in
`js/credentials.js`) and knows which method each key is for, so a forged label is refused instead
of choosing a weaker check. That list is also where a post-quantum method would be added later.
A new method may need more than a label: larger keys and signatures might not fit in a QR code.

A remittance ID is 10 random digits and 2 check digits.

## The phone-tied key

Each phone creates its own key pair and never gives out the private half. The government signs
the public half into the ID, and the phone signs every payment, so a copied QR code can't be used
to pay. On a new phone, the worker scans their backup QR code and takes a new selfie. Once the
government approves, the remittance ID stays the same and the old phone stops working.

## Not for real use

- `js/government-demo-signing-keys.js` is a published, throwaway private key. A real key must be
  created and held by the government.
- A real version needs servers, staff sign-in, encrypted storage for selfies, an audit log, and
  attempt limits per person as well as per phone. Here, limits live in the browser and can be cleared.
- Here the app and the remitter fetch the cancelled list whenever they are used. The plan is daily,
  so a cancelled ID could keep working for up to a day. A real remitter also needs a rule for how
  old a list may be before it stops taking payments.
