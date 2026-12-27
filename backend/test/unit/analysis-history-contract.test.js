const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET ||= "test-only-secret-not-for-production";

const app = require("../../src/app");

const MOCK_DIR = path.join(
  __dirname,
  "../../../frontend/src/mocks/analysisHistory",
);

const SUMMARY_KEYS = [
  "id",
  "datasetId",
  "datasetName",
  "datasetDeleted",
  "status",
  "streams",
  "modelMetric",
  "processedItems",
  "alertCount",
  "alertCountByType",
  "highestSeverity",
  "generatedAt",
  "createdAt",
];

const DETAIL_KEYS = [...SUMMARY_KEYS, "contractVersion", "request", "result"];

function loadMock(name) {
  return JSON.parse(fs.readFileSync(path.join(MOCK_DIR, `${name}.json`), "utf8"));
}

const mocks = {
  listPage1: loadMock("runs_list_page1"),
  listEmpty: loadMock("runs_list_empty"),
  latest: loadMock("run_latest"),
  latestNone: loadMock("run_latest_none"),
  detailWithAlerts: loadMock("run_detail_with_alerts"),
  detailNoAlerts: loadMock("run_detail_no_alerts"),
  validationError: loadMock("error_validation"),
  runNotFound: loadMock("error_run_not_found"),
};

function authHeaders(userId = "11111111-1111-4111-8111-111111111111") {
  return {
    authorization: `Bearer ${jwt.sign({ sub: userId }, process.env.JWT_SECRET)}`,
  };
}

function listen(server) {
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server.address().port)),
  );
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

async function withServer(fn) {
  const server = http.createServer(app);
  const port = await listen(server);

  try {
    await fn(port);
  } finally {
    await close(server);
  }
}

async function getJson(port, pathName, headers = authHeaders()) {
  const response = await fetch(`http://127.0.0.1:${port}${pathName}`, {
    headers,
  });
  return {
    status: response.status,
    body: await response.json(),
  };
}

test("ENG-02 mocks keep the Analysis History contract fields", () => {
  for (const item of mocks.listPage1.items) {
    assert.deepEqual(Object.keys(item).sort(), [...SUMMARY_KEYS].sort());
  }

  assert.deepEqual(Object.keys(mocks.listPage1).sort(), [
    "items",
    "page",
    "pageSize",
    "totalItems",
    "totalPages",
  ]);
  assert.deepEqual(mocks.listEmpty, {
    items: [],
    page: 1,
    pageSize: 20,
    totalItems: 0,
    totalPages: 0,
  });

  for (const detail of [
    mocks.latest,
    mocks.detailWithAlerts,
    mocks.detailNoAlerts,
  ]) {
    assert.deepEqual(Object.keys(detail).sort(), [...DETAIL_KEYS].sort());
    assert.equal(detail.result.status, detail.status);
    assert.equal(detail.result.generated_at, detail.generatedAt);
    assert.equal(detail.result.summary.processed_items, detail.processedItems);
    assert.equal(detail.result.summary.alert_count, detail.alertCount);
    assert.equal(detail.result.alerts.length, detail.alertCount);
    for (const alert of detail.result.alerts) {
      assert.equal(typeof alert.alert_id, "string");
    }
  }

  assert.deepEqual(mocks.latestNone, {
    error: "No analysis runs found",
    code: "RUN_NOT_FOUND",
  });
  assert.deepEqual(mocks.runNotFound, {
    error: "Analysis run not found",
    code: "RUN_NOT_FOUND",
  });
  assert.deepEqual(mocks.validationError, {
    error: "pageSize must be an integer from 1 to 100",
    code: "VALIDATION_ERROR",
  });
});

test("HIST-02 validation errors match the ENG-02 mock", async () => {
  await withServer(async (port) => {
    const response = await getJson(port, "/api/analysis/runs?pageSize=101");
    assert.equal(response.status, 400);
    assert.deepEqual(response.body, mocks.validationError);
  });
});

test("HIST-03 rejects a runId that is not a UUID", async () => {
  await withServer(async (port) => {
    const response = await getJson(port, "/api/analysis/runs/not-a-uuid");
    assert.equal(response.status, 400);
    assert.equal(response.body.code, "VALIDATION_ERROR");
    assert.equal(typeof response.body.error, "string");
  });
});

test("history endpoints reject requests without an access token", async () => {
  await withServer(async (port) => {
    for (const pathName of [
      "/api/analysis/runs",
      "/api/analysis/runs/latest",
      `/api/analysis/runs/${mocks.detailWithAlerts.id}`,
    ]) {
      const response = await getJson(port, pathName, {});
      assert.equal(response.status, 401, pathName);
    }
  });
});
