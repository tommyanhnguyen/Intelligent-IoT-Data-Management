const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { getStatus, startReplay } = require('../controllers/replayController');

// Live weather replay over MQTT (public demo)
router.get('/replay/weather', authMiddleware, getStatus);
router.post('/replay/weather/start', authMiddleware, startReplay);

module.exports = router;
