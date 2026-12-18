/**
 * LIVE WEATHER REPLAY (public demo)
 * ---------------------------------
 * Publishes the three month Avalon Airport file to the MQTT broker one
 * reading at a time, spread over REPLAY_DURATION_SECONDS (default 300).
 * The MQTT subscriber stores each reading, so the dashboard fills like a
 * live sensor feed. A restart clears the replay dataset first, so every
 * replay starts empty instead of showing data that is already there.
 *
 * Message contract: docs/contracts/mqtt-weather-message-contract-v0.1.md
 */
const fs = require("fs");
const path = require("path");
const mqtt = require("mqtt");
const pool = require("../db/pool");

const FIELDS = { field1: "temp", field2: "rhum", field3: "pres", field4: "wspd" };

const state = {
  running: false,
  sent: 0,
  total: 0,
  startedAt: null,
  endsAt: null,
  lastReadingTime: null,
  timer: null,
  client: null,
};

function config() {
  return {
    url: process.env.MQTT_URL,
    topic: process.env.REPLAY_TOPIC || "iiotdm/replay/avalon_airport",
    csv: process.env.REPLAY_CSV ||
      path.resolve(__dirname, "../../../datasets/avalon_airport_3months.csv"),
    durationSeconds: Number(process.env.REPLAY_DURATION_SECONDS || 300),
    datasetName: process.env.MQTT_DATASET_NAME || "weather-live",
    ownerId: process.env.THINGSPEAK_DATASET_OWNER_ID,
  };
}

// The CSV has a header "time,temp,rhum,pres,wspd" with ISO 8601 UTC times.
function loadReadings(file) {
  const [header, ...lines] = fs.readFileSync(file, "utf8").trim().split(/\r?\n/);
  const columns = header.split(",").map((name) => name.trim());
  return lines
    .map((line) => {
      const values = line.split(",");
      const row = Object.fromEntries(columns.map((name, index) => [name, values[index]]));
      const time = new Date(row.time);
      if (Number.isNaN(time.getTime())) return null;
      const message = { created_at: time.toISOString() };
      for (const [field, column] of Object.entries(FIELDS)) {
        const value = row[column];
        message[field] = value === undefined || value === "" ? null : Number(value);
      }
      return message;
    })
    .filter(Boolean)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

async function replayDatasetId(settings) {
  const result = await pool.query(
    `SELECT id FROM datasets
     WHERE name = $1 AND created_by = $2 AND deleted_at IS NULL
     LIMIT 1`,
    [settings.datasetName, settings.ownerId],
  );
  return result.rows[0]?.id ?? null;
}

function stopTimer() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  if (state.client) state.client.end(true);
  state.client = null;
}

async function status() {
  const settings = config();
  return {
    enabled: Boolean(settings.url),
    datasetId: settings.url ? await replayDatasetId(settings) : null,
    running: state.running,
    sent: state.sent,
    total: state.total,
    startedAt: state.startedAt,
    endsAt: state.endsAt,
    lastReadingTime: state.lastReadingTime,
    durationSeconds: settings.durationSeconds,
  };
}

/**
 * Start a replay. If one is already running and force is false, the running
 * replay is kept, so several viewers can watch the same live feed.
 */
async function start({ force = false } = {}) {
  const settings = config();
  if (!settings.url) {
    throw Object.assign(new Error("Live replay is off (MQTT_URL not set)"), {
      status: 409,
      code: "REPLAY_DISABLED",
    });
  }
  if (state.running && !force) return status();

  stopTimer();
  const readings = loadReadings(settings.csv);
  const datasetId = await replayDatasetId(settings);
  if (datasetId) {
    await pool.query("DELETE FROM timeseries WHERE dataset_id = $1", [datasetId]);
  }

  const intervalMs = Math.max(20, (settings.durationSeconds * 1000) / readings.length);
  Object.assign(state, {
    running: true,
    sent: 0,
    total: readings.length,
    startedAt: new Date().toISOString(),
    endsAt: new Date(Date.now() + readings.length * intervalMs).toISOString(),
    lastReadingTime: null,
  });

  const client = mqtt.connect(settings.url, { reconnectPeriod: 2000 });
  state.client = client;
  const begin = Date.now();
  state.timer = setInterval(() => {
    // Catch up if the timer fell behind, so the replay ends on time.
    const due = Math.min(readings.length, Math.floor((Date.now() - begin) / intervalMs) + 1);
    while (state.sent < due && client.connected) {
      const reading = readings[state.sent];
      client.publish(settings.topic, JSON.stringify(reading), { qos: 1 });
      state.lastReadingTime = reading.created_at;
      state.sent += 1;
    }
    if (state.sent >= readings.length) {
      state.running = false;
      setTimeout(stopTimer, 2000);
    }
  }, Math.min(intervalMs, 250));

  console.log(`Replay: ${readings.length} readings over ${settings.durationSeconds}s to ${settings.topic}`);
  return status();
}

module.exports = { start, status, loadReadings };
