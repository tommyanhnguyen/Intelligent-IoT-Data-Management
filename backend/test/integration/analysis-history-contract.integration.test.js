const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");
const { randomUUID } = require("node:crypto");

require("dotenv").config();

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

if (!TEST_DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL is required");
}

process.env.JWT_SECRET ||= "test-only-secret-not-for-production";

const SCHEMA = `analysis_hist_contract_${randomUUID().replace(/-/g, "")}`;
const separator = TEST_DATABASE_URL.includes("?") ? "&" : "?";
process.env.DATABASE_URL = `${TEST_DATABASE_URL}${separator}options=-csearch_path%3D${SCHEMA}`;

const app = require("../../src/app");
const appPool = require("../../src/db/pool");

const MOCK_DIR = path.join(
  __dirname,
  "../../../frontend/src/mocks/analysisHistory",
);

const migrationPaths = [
  "005_analysis_runs_and_alerts.sql",
  "006_extend_analysis_runs.sql",
].map((file) => path.join(__dirname, "../../src/db/migrations", file));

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
  runNotFound: loadMock("error_run_not_found"),
};

const adminPool = new Pool({ connectionString: TEST_DATABASE_URL });
const ownerId = randomUUID();
const emptyUserId = randomUUID();

function authHeaders(userId) {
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

function normalizeContract(value) {
  if (Array.isArray(value)) return value.map(normalizeContract);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [
        key,
        normalizeContract(nested),
      ]),
    );
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const millis = Date.parse(value);
    if (Number.isFinite(millis)) return new Date(millis).toISOString();
  }
  return value;
}

function assertMatchesMock(actual, mock) {
  assert.deepEqual(normalizeContract(actual), normalizeContract(mock));
}

function detailFromListItem(item) {
  return {
    ...item,
    contractVersion: "0.1",
    request: {
      model: {
        detector: "isolationforest",
        metric: item.modelMetric,
        parameters: {},
      },
      correlation: {
        streams: item.streams,
        window_size: 20,
        step_size: 10,
        method: "pearson",
      },
    },
    result: {
      status: item.status,
      generated_at: item.generatedAt,
      alerts: [
        {
          timestamp: item.generatedAt,
          alert_type: "CORRELATION_CHANGE",
          target: { entity_id: null, metrics: item.streams },
          method: "Rolling_Pearson_Correlation",
          score: 0.27,
          score_metadata: {
            type: "absolute_correlation_delta",
            normalized: false,
          },
          severity: item.highestSeverity,
          message: "Correlation change detected",
          time_window: {
            start: item.generatedAt,
            end: item.generatedAt,
            window_size: 20,
            step_size: 10,
          },
          supporting_values: { delta: 0.27 },
          source: { component: "correlation" },
          alert_id: randomUUID(),
        },
      ],
      summary: {
        processed_items: item.processedItems,
        alert_count: item.alertCount,
      },
      errors: [],
    },
  };
}

async function insertRun(client, userId, detail) {
  await client.query(
    `INSERT INTO analysis_runs
      (
        id, user_id, dataset_id, dataset_name, streams, settings, request,
        result, status, contract_version, generated_at, created_at
      )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      detail.id,
      userId,
      detail.datasetId,
      detail.datasetName,
      JSON.stringify(detail.streams),
      JSON.stringify(detail.request),
      JSON.stringify(detail.request),
      JSON.stringify(detail.result),
      detail.status,
      detail.contractVersion,
      detail.generatedAt,
      detail.createdAt,
    ],
  );

  for (const alert of detail.result.alerts) {
    await client.query(
      `INSERT INTO analysis_alerts
        (
          id, run_id, timestamp, alert_type, target, method, message, source,
          score, score_metadata, severity, time_window, supporting_values
        )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        alert.alert_id,
        detail.id,
        alert.timestamp,
        alert.alert_type,
        JSON.stringify(alert.target),
        alert.method,
        alert.message,
        JSON.stringify(alert.source),
        alert.score,
        JSON.stringify(alert.score_metadata),
        alert.severity,
        alert.time_window == null ? null : JSON.stringify(alert.time_window),
        JSON.stringify(alert.supporting_values),
      ],
    );
  }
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

async function getJson(port, pathName, userId) {
  const response = await fetch(`http://127.0.0.1:${port}${pathName}`, {
    headers: authHeaders(userId),
  });
  return {
    status: response.status,
    body: await response.json(),
  };
}

test.before(async () => {
  const client = await adminPool.connect();

  try {
    await client.query(`CREATE SCHEMA "${SCHEMA}"`);
    await client.query(`SET search_path TO "${SCHEMA}", public`);
    await client.query(`
      CREATE TABLE auth_users (
        id UUID PRIMARY KEY
      );

      CREATE TABLE datasets (
        id INTEGER PRIMARY KEY,
        name TEXT,
        created_by UUID,
        deleted_at TIMESTAMPTZ
      );
    `);

    for (const migrationPath of migrationPaths) {
      await client.query(fs.readFileSync(migrationPath, "utf8"));
    }

    await client.query("INSERT INTO auth_users (id) VALUES ($1), ($2)", [
      ownerId,
      emptyUserId,
    ]);
    await client.query(
      `INSERT INTO datasets (id, name, created_by, deleted_at)
       VALUES
         (42, 'melbourne-weather-replay', $1, NULL),
         (37, 'thingspeak-12397', $1, '2026-11-18T00:00:00Z')`,
      [ownerId],
    );

    const detailsById = {
      [mocks.detailWithAlerts.id]: mocks.detailWithAlerts,
      [mocks.detailNoAlerts.id]: mocks.detailNoAlerts,
    };

    for (const item of mocks.listPage1.items) {
      await insertRun(
        client,
        ownerId,
        detailsById[item.id] || detailFromListItem(item),
      );
    }
  } finally {
    client.release();
  }
});

test.after(async () => {
  await adminPool.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await adminPool.end();
  await appPool.end();
});

test("HIST-02 returns the ENG-02 list mock from the real API", async () => {
  await withServer(async (port) => {
    const response = await getJson(port, "/api/analysis/runs", ownerId);
    assert.equal(response.status, 200);
    assertMatchesMock(response.body, mocks.listPage1);
  });
});

test("HIST-02 returns the ENG-02 empty list mock from the real API", async () => {
  await withServer(async (port) => {
    const response = await getJson(
      port,
      "/api/analysis/runs?page=1&pageSize=20",
      emptyUserId,
    );
    assert.equal(response.status, 200);
    assertMatchesMock(response.body, mocks.listEmpty);
  });
});

test("HIST-01 returns the ENG-02 latest run mock from the real API", async () => {
  await withServer(async (port) => {
    const response = await getJson(port, "/api/analysis/runs/latest", ownerId);
    assert.equal(response.status, 200);
    assertMatchesMock(response.body, mocks.latest);
  });
});

test("HIST-01 empty state matches the ENG-02 mock from the real API", async () => {
  await withServer(async (port) => {
    const response = await getJson(
      port,
      "/api/analysis/runs/latest",
      emptyUserId,
    );
    assert.equal(response.status, 404);
    assertMatchesMock(response.body, mocks.latestNone);
  });
});

test("HIST-03 returns the ENG-02 run detail mocks from the real API", async () => {
  await withServer(async (port) => {
    const withAlerts = await getJson(
      port,
      `/api/analysis/runs/${mocks.detailWithAlerts.id}`,
      ownerId,
    );
    assert.equal(withAlerts.status, 200);
    assertMatchesMock(withAlerts.body, mocks.detailWithAlerts);

    const noAlerts = await getJson(
      port,
      `/api/analysis/runs/${mocks.detailNoAlerts.id}`,
      ownerId,
    );
    assert.equal(noAlerts.status, 200);
    assertMatchesMock(noAlerts.body, mocks.detailNoAlerts);
  });
});

test("HIST-03 missing runs match the ENG-02 not found mock from the real API", async () => {
  await withServer(async (port) => {
    const response = await getJson(
      port,
      `/api/analysis/runs/${randomUUID()}`,
      ownerId,
    );
    assert.equal(response.status, 404);
    assertMatchesMock(response.body, mocks.runNotFound);
  });
});
