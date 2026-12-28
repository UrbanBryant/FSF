import Argon2 from "@phi-ag/argon2";
import { createWorker } from "./core.js";
// Wrangler must load this asset as a precompiled WebAssembly.Module.
// @ts-expect-error
import wasmModule from "@phi-ag/argon2/argon2.wasm";

if (!(wasmModule instanceof WebAssembly.Module)) {
  throw new TypeError("Wrangler did not provide a precompiled WebAssembly.Module");
}

const wasmInstance = await WebAssembly.instantiate(wasmModule);
const argon2 = new Argon2(wasmInstance);

export default createWorker(argon2);
