/**
 * REPLAY CONTROLLER
 * GET  /api/replay/weather        current live replay status
 * POST /api/replay/weather/start  start a replay; { "force": true } restarts it
 */
const weatherReplay = require("../ingestion/weatherReplay");

const fail = (res, err) =>
  res.status(err.status || 500).json({
    error: err.status ? err.message : "Live replay failed",
    code: err.code || "INTERNAL_ERROR",
  });

const getStatus = async (_req, res) => {
  try {
    return res.json(await weatherReplay.status());
  } catch (err) {
    console.error("Replay status failed:", err);
    return fail(res, err);
  }
};

const startReplay = async (req, res) => {
  try {
    return res.json(await weatherReplay.start({ force: req.body?.force === true }));
  } catch (err) {
    console.error("Replay start failed:", err);
    return fail(res, err);
  }
};

module.exports = { getStatus, startReplay };
