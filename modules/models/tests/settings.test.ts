import assert from "node:assert/strict";
import test from "node:test";
import { fromThisSite, modelOptions } from "../server.ts";

test("only the board's own pages may change the model", () => {
  const site = "http://127.0.0.1:3000";
  assert.equal(fromThisSite("http://127.0.0.1:3000", site), true);
  assert.equal(fromThisSite("http://localhost:3000", site), true);
  for (const origin of [undefined, "null", "https://evil.example", "http://evil.example:3000", "http://127.0.0.1:8770"]) assert.equal(fromThisSite(origin, site), false, String(origin));
});

test("free models come first, and a priced one shows its price per million tokens", () => {
  const options = modelOptions({ data: [
    { id: "paid", pricing: { prompt: "0.00000015", completion: "0.0000006" } },
    { id: "unknown" },
    { id: "vendor/x:free" },
    { id: "zero", pricing: { prompt: "0", completion: "0" } },
  ] });
  assert.deepEqual(options.map((o) => [o.id, o.free, o.price]), [["vendor/x:free", true, null], ["zero", true, null], ["paid", false, "$0.15 / $0.6"], ["unknown", false, null]]);
  assert.deepEqual(modelOptions(null), []);
});
