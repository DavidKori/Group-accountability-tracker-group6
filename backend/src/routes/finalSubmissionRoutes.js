import express from "express";
const router = express.Router();
import ctrl from "../controllers/finalSubmissionController.js";
import protect from "../middlewares/authMiddleware.js";

router.use(protect);

// Create — leader only (controller enforces the role)
router.post("/", ctrl.createSubmission);

// List — role aware
router.get("/", ctrl.listSubmissions);

// Get one
router.get("/:id", ctrl.getSubmission);

// Lecturer actions — grade, request redo, clear redo
router.put("/:id/grade", ctrl.gradeSubmission);
router.put("/:id/redo", ctrl.requestRedo);
router.put("/:id/clear-redo", ctrl.clearRedo);

// Leader delete (only before grading)
router.delete("/:id", ctrl.deleteSubmission);

export default router;
