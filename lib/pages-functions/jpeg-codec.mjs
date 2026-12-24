import decodeJpeg, { init as initJpegDecode } from "@jsquash/jpeg/decode.js";
import encodeJpeg, { init as initJpegEncode } from "@jsquash/jpeg/encode.js";
import JPEG_DECODE_WASM from "@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm";
import JPEG_ENCODE_WASM from "@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm";
import { normalizeJpeg } from "./jpeg.mjs";

let codecReady = null;

async function initializeCodec() {
  if (!codecReady) {
    codecReady = Promise.all([
      initJpegDecode(JPEG_DECODE_WASM),
      initJpegEncode(JPEG_ENCODE_WASM)
    ]).catch((error) => {
      codecReady = null;
      throw new Error("Le moteur de validation JPEG est indisponible.", { cause: error });
    });
  }
  await codecReady;
}

export async function normalizeJpegOnServer(input) {
  await initializeCodec();
  return normalizeJpeg(input, {
    decode: decodeJpeg,
    encode: encodeJpeg
  });
}
