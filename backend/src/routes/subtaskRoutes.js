import express from "express";
const router = express.Router();
import ctrl from "../controllers/groupController.js";
import protect from "../middlewares/authMiddleware.js";

router.use(protect);

router.get("/:subtaskId", ctrl.getSubtaskById);
router.put("/:subtaskId", ctrl.updateSubtaskById);

export default router;
