// Draws and reads the backup QR code.
var Qr = (function () {
  'use strict';
  var PREFIX = 'REMITTANCE-ID-DEMO:';

  function draw(token) {
    var qr = qrcode(0, 'M');
    qr.addData(PREFIX + token, 'Byte');
    qr.make();
    var margin = 4; // blank border, in modules, that scanners need
    var count = qr.getModuleCount();
    var scale = Math.ceil(1000 / (count + margin * 2));
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = (count + margin * 2) * scale;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    for (var row = 0; row < count; row++) {
      for (var col = 0; col < count; col++) {
        if (qr.isDark(row, col)) ctx.fillRect((col + margin) * scale, (row + margin) * scale, scale, scale);
      }
    }
    return canvas.toDataURL('image/png');
  }

  // Returns the signed ID in a picture of the QR code, or null.
  async function read(file) {
    var url = URL.createObjectURL(file);
    try {
      var img = new Image();
      img.src = url;
      await img.decode();
      var shrink = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * shrink);
      canvas.height = Math.round(img.naturalHeight * shrink);
      var ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      var pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var found = jsQR(pixels.data, pixels.width, pixels.height);
      return found && found.data.indexOf(PREFIX) === 0 ? found.data.slice(PREFIX.length) : null;
    } catch (e) {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return { draw: draw, read: read };
})();
