import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import { test } from "node:test";

test("the local proxy never tunnels to this machine or the local network", async (t) => {
  const proxy = spawn(process.execPath, ["scripts/connect-proxy.mjs"], { env: { ...process.env, CONNECT_PROXY_PORT: "18897" } });
  t.after(() => proxy.kill());
  await once(proxy.stdout, "data");
  for (const path of ["localhost:443", "127.0.0.1:80", "2130706433:80", "192.168.1.1:443", "169.254.169.254:80", "example.com:22"]) {
    const request = http.request({ port: 18897, host: "127.0.0.1", method: "CONNECT", path }).end();
    const [response] = await once(request, "connect");
    assert.equal(response.statusCode, 403, path);
  }
});
