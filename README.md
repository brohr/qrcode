# My QR for remittance

A one-page web app. A worker enters their name, father's name, passport number and
Overseas Worker ID Card (OWIC) number, and gets a QR code holding those details.
The code can accompany a remittance so that the person can be uniquely identified.

It is a static site with no build step and no server. Open `index.html`, or publish the
repository root with GitHub Pages (Settings > Pages > Deploy from a branch > `/ (root)`).

## What the QR code contains

Plain UTF-8 text, one field per line, always in this order:

```
Name: EXAMPLE NAME
Father's name: EXAMPLE FATHER
Passport number: XX000000
OWIC number: 000000
```

To read a line, split it at the first `: `. The text is not encrypted or signed: anyone who
scans the code can read it, and a code alone does not prove who someone is.

## Demo of the signed remittance ID

`demo/` is a separate clickable demo with made-up people. See [demo/README.md](demo/README.md).

## Privacy

Details are handled only in the browser. Nothing is sent, stored or logged, and the page's
Content Security Policy blocks network requests. This repository is public, so never commit
real personal details to it.

## Third-party code

`vendor/qrcode.js` is [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)
by Kazuhiko Arase, MIT License.

`vendor/jsQR.js` is [jsQR](https://github.com/cozmo/jsQR) 1.4.0, Apache License 2.0
(`vendor/jsQR-LICENSE.txt`). Only the demo uses it.
