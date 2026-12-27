import assert from "node:assert/strict";
import { bytesFromD1Blob } from "../lib/pages-functions/http.js";

const d1ReturnedBlob = [0xff, 0xd8, 0xff, 0xd9];
const bytes = bytesFromD1Blob(d1ReturnedBlob);
assert.ok(bytes instanceof Uint8Array);
assert.deepEqual([...bytes], d1ReturnedBlob);
assert.equal(bytes.byteLength, 4);

const arrayBuffer = Uint8Array.from([1, 2, 3, 4]).buffer;
assert.deepEqual([...bytesFromD1Blob(arrayBuffer)], [1, 2, 3, 4]);

const viewBacking = Uint8Array.from([99, 10, 11, 99]);
const view = new DataView(viewBacking.buffer, 1, 2);
assert.deepEqual([...bytesFromD1Blob(view)], [10, 11]);

assert.equal(bytesFromD1Blob(null), null);
assert.equal(bytesFromD1Blob("not binary"), null);
assert.equal(bytesFromD1Blob([0, 256]), null);
assert.equal(bytesFromD1Blob([0, 1.5]), null);
assert.equal(bytesFromD1Blob([]).byteLength, 0);

console.log("D1 BLOB response conversion tests passed.");
