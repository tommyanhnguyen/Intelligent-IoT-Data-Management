const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");

process.env.JWT_SECRET ||= "test-only-secret-not-for-production";

const app = require("../../src/app");

function listen(server) {
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server.address().port)),
  );
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}
test("helmet adds security headers to responses", async () => {
  const backendServer = http.createServer(app);
  const backendPort = await listen(backendServer);

  try {
    const response = await fetch(`http://127.0.0.1:${backendPort}/health`);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.ok(response.headers.get("content-security-policy"));
    assert.equal(response.headers.get("x-powered-by"), null);
  } finally {
    await close(backendServer);
  }
});
test("login is blocked with 429 after 5 failed attempts", async () => {
  const backendServer = http.createServer(app);
  const backendPort = await listen(backendServer);

  const tryLogin = () =>
    fetch(`http://127.0.0.1:${backendPort}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

  try {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await tryLogin();
      await response.text();
      assert.notEqual(response.status, 429, `attempt ${attempt}`);
    }

    const blocked = await tryLogin();
    const body = await blocked.json();

    assert.equal(blocked.status, 429);
    assert.equal(body.error.code, "TOO_MANY_LOGIN_ATTEMPTS");
  } finally {
    await close(backendServer);
  }
});