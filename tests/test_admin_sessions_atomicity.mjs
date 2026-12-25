import assert from "node:assert/strict";
import { onRequestDelete } from "../functions/api/admin/admins/[id]/sessions.js";

const batchedStatements = [];
let batchCalls = 0;
const DB = {
  prepare(sql) {
    return {
      sql,
      params: [],
      bind(...params) {
        return {
          sql,
          params,
          async first() {
            assert.match(sql, /FROM admin_users/);
            return { id: "admin-1", role: "admin" };
          }
        };
      }
    };
  },
  async batch(statements) {
    batchCalls += 1;
    batchedStatements.push(...statements);
    return [{ meta: { changes: 3 } }, { meta: { changes: 1 } }];
  }
};

const response = await onRequestDelete({
  data: { admin: { id: "developer-1", role: "developer" } },
  params: { id: "admin-1" },
  env: { DB }
});

assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { success: true, revoked_count: 3 });
assert.equal(batchCalls, 1, "Revocation and audit must use one D1 batch transaction");
assert.equal(batchedStatements.length, 2, "The batch must contain deletion and audit statements");
assert.match(batchedStatements[0].sql, /^DELETE FROM admin_sessions/);
assert.deepEqual(batchedStatements[0].params, ["admin-1"]);
assert.match(batchedStatements[1].sql, /^INSERT INTO audit_events/);
assert.match(batchedStatements[1].sql, /'admin_sessions_revoked'/);
assert.deepEqual(batchedStatements[1].params.slice(1), ["developer-1", "admin-1"]);

console.log("Atomic session revocation test passed: session deletion and audit insertion are issued in one D1 batch.");
