import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import decodeJpeg, { init as initJpegDecode } from "@jsquash/jpeg/decode.js";
import encodeJpeg, { init as initJpegEncode } from "@jsquash/jpeg/encode.js";
import { createStrictDecoder, inspectJpeg, normalizeJpeg } from "../lib/pages-functions/jpeg.mjs";

const decodeWasm = await readFile(new URL("../node_modules/@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm", import.meta.url));
const encodeWasm = await readFile(new URL("../node_modules/@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm", import.meta.url));

const strictJpegDecoder = createStrictDecoder(decodeJpeg);
await initJpegDecode(await WebAssembly.compile(decodeWasm), { printErr: strictJpegDecoder.printErr });
await initJpegEncode(await WebAssembly.compile(encodeWasm));

const width = 96;
const height = 64;
const pixels = new Uint8ClampedArray(width * height * 4);
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    const index = (y * width + x) * 4;
    pixels[index] = (x * 3) % 256;
    pixels[index + 1] = (y * 4) % 256;
    pixels[index + 2] = (x + y) % 256;
    pixels[index + 3] = 255;
  }
}

const validJpeg = new Uint8Array(await encodeJpeg({ data: pixels, width, height }, { quality: 82 }));
const codec = { decode: strictJpegDecoder.decode, encode: encodeJpeg };

assert.deepEqual(inspectJpeg(validJpeg), { width, height });

const normalized = await normalizeJpeg(validJpeg, codec);
assert.equal(normalized.width, width);
assert.equal(normalized.height, height);
assert.ok(normalized.fileSizeBytes > 0 && normalized.fileSizeBytes < 500_000);
assert.deepEqual(inspectJpeg(normalized.bytes), { width, height });

const decodedAgain = await strictJpegDecoder.decode(
  normalized.bytes.buffer.slice(normalized.bytes.byteOffset, normalized.bytes.byteOffset + normalized.bytes.byteLength),
  { preserveOrientation: true }
);
assert.equal(decodedAgain.width, width);
assert.equal(decodedAgain.height, height);
assert.equal(decodedAgain.data.byteLength, width * height * 4);

// Une donnée APP2 arbitraire simule des métadonnées à éliminer lors du réencodage.
const app2 = new Uint8Array([0xff, 0xe2, 0x00, 0x06, 0x54, 0x45, 0x53, 0x54]);
const jpegWithMetadata = new Uint8Array(validJpeg.length + app2.length);
jpegWithMetadata.set(validJpeg.subarray(0, 2), 0);
jpegWithMetadata.set(app2, 2);
jpegWithMetadata.set(validJpeg.subarray(2), 2 + app2.length);
assert.throws(() => inspectJpeg(jpegWithMetadata), /métadonnées/);
const metadataCleaned = await normalizeJpeg(jpegWithMetadata, codec);
assert.deepEqual(inspectJpeg(metadataCleaned.bytes), { width, height });

// L'en-tête reste plausible, mais le flux de pixels est supprimé. MozJPEG peut
// récupérer les pixels en émettant un avertissement : le wrapper strict le refuse.
let sosIndex = -1;
for (let index = 0; index < validJpeg.length - 1; index += 1) {
  if (validJpeg[index] === 0xff && validJpeg[index + 1] === 0xda) {
    sosIndex = index;
    break;
  }
}
assert.ok(sosIndex >= 0);
const sosLength = (validJpeg[sosIndex + 2] << 8) | validJpeg[sosIndex + 3];
const scanStart = sosIndex + 2 + sosLength;
const truncatedScan = new Uint8Array(scanStart + 2);
truncatedScan.set(validJpeg.subarray(0, scanStart));
truncatedScan.set([0xff, 0xd9], scanStart);
await assert.rejects(() => normalizeJpeg(truncatedScan, codec), /endommagé|décodé/i);

// Les limites sont aussi contrôlées après décodage, pas seulement dans l'en-tête.
await assert.rejects(
  () => normalizeJpeg(validJpeg, {
    decode: async () => ({ width: 1201, height: 1, data: new Uint8ClampedArray(1201 * 4) }),
    encode: encodeJpeg
  }),
  /dimensions décodés/i
);

// Le wrapper doit aussi refuser tout avertissement du décodeur même si celui-ci
// retourne malgré tout un tableau de pixels.
const diagnosticDecoder = createStrictDecoder(async () => {
  diagnosticDecoder.printErr("Corrupt JPEG data: premature end of data segment");
  return { width, height, data: pixels };
});
await assert.rejects(
  () => diagnosticDecoder.decode(new ArrayBuffer(0)),
  /corruption ou une troncature/i
);

console.log("JPEG full decode/re-encode tests passed.");
