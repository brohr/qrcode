// The government public key that the worker app and the remitter are shipped with.
// It can check signatures but cannot create them. Each key is
// listed with the only signing method it is trusted for. Demo key: replace before any real use.
var GOVERNMENT_PUBLIC_KEYS = {
  "demo-key-1": {
    "method": "ECDSA-P256-SHA256",
    "publicKey": {
      "kty": "EC",
      "crv": "P-256",
      "x": "Nj_aUE_7NNh0nT0rYvVQu7dKUAjQFfevnSknwAenEMw",
      "y": "08O6pOKCemsQEKAxoVQU0tjp4Bh6ikmOoYQrl1d3jWY"
    }
  }
};
