const express = require("express");

const router = express.Router();

const {
    getMatches,
    getBalls
} = require("../controllers/matchController");

router.get("/", getMatches);

router.get("/:id/balls", getBalls);

module.exports = router;