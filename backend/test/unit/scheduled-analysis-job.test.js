const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

// Replace the database and analytics modules with small fakes, so the job
// can be tested without PostgreSQL or the Flask service.
const src = path.resolve(__dirname, "../../src");
const calls = { analyses: 0, saves: 0, lookups: [] };
const savedSlots = new Set();

function stub(relativePath, exports) {
  const file = require.resolve(path.join(src, relativePath));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
}

stub("repositories/datasetRepository", {
  findByName: async (name) => {
    calls.lookups.push(name);
    return name === "missing-dataset" ? null : { id: "dataset-1", name };
  },
});
stub("services/analyseService", {
  runAnalysis: async () => {
    calls.analyses += 1;
    return {
      result: { status: "success", alerts: [] },
      datasetName: "weather-live",
      storedRequest: { correlation: { streams: ["temperature", "humidity"] } },
    };
  },
});
stub("repositories/analysisRepository", {
  hasScheduledRun: async ({ scheduledFor }) => savedSlots.has(+scheduledFor),
  saveAnalysisRun: async ({ scheduledFor }) => {
    calls.saves += 1;
    savedSlots.add(+scheduledFor);
    return { runId: `run-${calls.saves}` };
  },
});

process.env.THINGSPEAK_DATASET_OWNER_ID = "owner-1";

const {
  resolveDatasetName,
  startScheduledAnalysisJob,
} = require("../../src/jobs/scheduledAnalysisJob");

const quiet = { info() {}, warn() {}, error() {} };
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

function reset() {
  calls.analyses = 0;
  calls.saves = 0;
  calls.lookups = [];
  savedSlots.clear();
}

test("a disabled job does not throw on a bad interval", () => {
  process.env.SCHEDULED_ANALYSIS_INTERVAL_MS = "30000";
  try {
    const job = startScheduledAnalysisJob({ enabled: false, logger: quiet });
    job.stop();
  } finally {
    delete process.env.SCHEDULED_ANALYSIS_INTERVAL_MS;
  }
});

test("an enabled job rejects an interval under one minute", () => {
  process.env.SCHEDULED_ANALYSIS_INTERVAL_MS = "30000";
  try {
    assert.throws(
      () => startScheduledAnalysisJob({ enabled: true, logger: quiet }),
      { message: /at least 60000/ },
    );
  } finally {
    delete process.env.SCHEDULED_ANALYSIS_INTERVAL_MS;
  }
});

test("a restart in the same slot saves only one run", async () => {
  reset();
  const first = startScheduledAnalysisJob({ enabled: true, intervalMs: 60000, logger: quiet });
  await settle();
  first.stop();

  const second = startScheduledAnalysisJob({ enabled: true, intervalMs: 60000, logger: quiet });
  await settle();
  second.stop();

  assert.equal(calls.analyses, 1);
  assert.equal(calls.saves, 1);
});

test("the job uses the weather-live dataset by default", async () => {
  reset();
  delete process.env.SCHEDULED_ANALYSIS_DATASET_NAME;
  delete process.env.MQTT_DATASET_NAME;
  assert.equal(resolveDatasetName(), "weather-live");

  const job = startScheduledAnalysisJob({ enabled: true, intervalMs: 60000, logger: quiet });
  await settle();
  job.stop();

  assert.deepEqual(calls.lookups, ["weather-live"]);
});

test("the job skips the run when the dataset does not exist yet", async () => {
  reset();
  process.env.SCHEDULED_ANALYSIS_DATASET_NAME = "missing-dataset";
  try {
    const job = startScheduledAnalysisJob({ enabled: true, intervalMs: 60000, logger: quiet });
    await settle();
    job.stop();
  } finally {
    delete process.env.SCHEDULED_ANALYSIS_DATASET_NAME;
  }

  assert.equal(calls.analyses, 0);
  assert.equal(calls.saves, 0);
});
