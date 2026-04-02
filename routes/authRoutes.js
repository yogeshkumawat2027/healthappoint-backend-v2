const express = require("express");
const {
	register,
	login,
	getMe,
	completeProfile,
} = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.get("/me", protect, getMe);
router.put("/complete-profile", protect, upload.single("image"), completeProfile);

module.exports = router;
