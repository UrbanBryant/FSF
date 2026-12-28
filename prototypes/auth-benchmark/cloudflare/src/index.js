import Argon2 from "@phi-ag/argon2";
import { createWorker } from "./handler.js";
// @ts-expect-error Wrangler loads this asset as a precompiled WebAssembly.Module.
import wasmModule from "@phi-ag/argon2/argon2.wasm";

const wasmInstance = await WebAssembly.instantiate(wasmModule);
const argon2 = new Argon2(wasmInstance);

export default createWorker(argon2);
