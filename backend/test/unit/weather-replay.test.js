const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadReadings } = require("../../src/ingestion/weatherReplay");

test("replay file rows become contract messages in time order", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "replay-")), "w.csv");
  fs.writeFileSync(file, [
    "time,temp,rhum,pres,wspd",
    "2026-09-01T01:00:00Z,20,42,1015.2,22.7",
    "2026-09-01T00:00:00Z,17.9,61,1015.8,",
    "not a time,1,2,3,4",
  ].join("\n"));
  const readings = loadReadings(file);
  assert.equal(readings.length, 2);
  assert.deepEqual(readings[0], {
    created_at: "2026-09-01T00:00:00.000Z", field1: 17.9, field2: 61, field3: 1015.8, field4: null,
  });
  assert.equal(readings[1].created_at, "2026-09-01T01:00:00.000Z");
});

test("the shipped three month file loads", () => {
  const readings = loadReadings(path.resolve(__dirname, "../../../datasets/avalon_airport_3months.csv"));
  assert.ok(readings.length > 2000);
});
