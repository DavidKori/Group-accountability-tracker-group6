import mongoose from "mongoose";

// Grade boundaries. Used both for storage and for display.
const GRADE_FROM_MARK = (mark) => {
  if (mark === null || mark === undefined) return "";
  const m = Number(mark);
  if (Number.isNaN(m)) return "";
  if (m >= 70) return "A";
  if (m >= 60) return "B";
  if (m >= 50) return "C";
  if (m >= 40) return "D";
  if (m >= 1) return "E";
  return "";
};

const compiledItemSchema = new mongoose.Schema(
  {
    subtaskId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    title: { type: String, required: true, trim: true },
    content: { type: String, default: "" }, // rich-text HTML from the member
    assigneeName: { type: String, default: "" },
    assigneeId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    status: {
      type: String,
      enum: ["todo", "in-progress", "in-review", "done"],
      default: "done",
    },
    completedAt: { type: Date },
    comments: { type: String, default: "" }, // leader notes on individual items
    order: { type: Number, default: 0 }, // leader-chosen position in compiled doc
  },
  { _id: false },
);

const finalSubmissionSchema = new mongoose.Schema(
  {
    // ── Identification ────────────────────────────────────────────
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Group",
      required: true,
      index: true,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
      index: true,
    },
    lecturer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    leader: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // ── Compiled content ──────────────────────────────────────────
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" }, // leader's intro note
    compiledItems: { type: [compiledItemSchema], default: [] },
    compiledOrder: {
      type: String,
      enum: ["subtask-created", "custom"],
      default: "subtask-created",
    },

    // ── Lifecycle ─────────────────────────────────────────────────
    status: {
      type: String,
      enum: ["submitted", "redo-requested", "graded"],
      default: "submitted",
      index: true,
    },
    submittedAt: { type: Date, default: Date.now },

    // ── Lecturer assessment ───────────────────────────────────────
    marks: { type: Number, min: 0, max: 100, default: null },
    grade: {
      type: String,
      enum: ["", "A", "B", "C", "D", "E"],
      default: "",
    },
    lecturerFeedback: { type: String, default: "" },
    assessedAt: { type: Date, default: null },
    assessedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // ── Redo tracking ─────────────────────────────────────────────
    // Kept separate from grade so a graded submission can still be
    // asked for a redo without losing the grade.
    redoRequested: { type: Boolean, default: false },
    redoFeedback: { type: String, default: "" },
    redoRequestedAt: { type: Date, default: null },
    redoRequestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Set when the leader resubmits after a redo request.
    resubmittedAt: { type: Date, default: null },
    previousVersions: [
      {
        title: String,
        description: String,
        compiledItems: mongoose.Schema.Types.Mixed,
        submittedAt: Date,
        marks: Number,
        grade: String,
        lecturerFeedback: String,
      },
    ],
  },
  { timestamps: true },
);

// Auto-compute grade whenever marks change
finalSubmissionSchema.pre("save", function () {
  if (this.isModified("marks")) {
    this.grade = GRADE_FROM_MARK(this.marks);
  }
});

finalSubmissionSchema.index({ group: 1, submittedAt: -1 });
finalSubmissionSchema.index({ lecturer: 1, status: 1 });
finalSubmissionSchema.index({ project: 1, group: 1 });

finalSubmissionSchema.statics.gradeFromMark = GRADE_FROM_MARK;

export default mongoose.model("FinalSubmission", finalSubmissionSchema);
