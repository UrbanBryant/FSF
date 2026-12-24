import assert from "node:assert/strict";
import { inspectJpeg } from "../lib/pages-functions/jpeg.mjs";

function jpeg(width, height, options = {}) {
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, (height >> 8) & 255, height & 255,
    (width >> 8) & 255, width & 255, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  const exif = options.exif ? [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00] : [];
  return new Uint8Array([0xff, 0xd8, ...exif, ...sof, 0xff, 0xd9]);
}

assert.deepEqual(inspectJpeg(jpeg(1200, 900)), { width: 1200, height: 900 });
assert.deepEqual(inspectJpeg(jpeg(800, 1200)), { width: 800, height: 1200 });
assert.throws(() => inspectJpeg(jpeg(1201, 900)), /dimensions/);
assert.throws(() => inspectJpeg(jpeg(1000, 13000)), /dimensions/);
assert.throws(() => inspectJpeg(jpeg(800, 600, { exif: true })), /métadonnées/);
assert.throws(() => inspectJpeg(new Uint8Array([1, 2, 3, 4])), /JPEG/);
console.log("JPEG validation tests passed.");
