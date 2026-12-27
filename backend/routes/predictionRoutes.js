const express = require("express");

const router = express.Router();

const {
  createPrediction,
  getMyPredictions,
  getLeaderboard,
} = require("../controllers/predictionController");

const {
  authenticate,
} = require("../middleware/authMiddleware");

router.post(
  "/:id/predictions",
  authenticate,
  createPrediction
);

router.get(
  "/:id/predictions/me",
  authenticate,
  getMyPredictions
);

router.get(
  "/:id/leaderboard",
  getLeaderboard
);

module.exports = router;