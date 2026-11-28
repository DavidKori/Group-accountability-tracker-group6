import FinalSubmission from "../models/FinalSubmission.js";
import Group from "../models/Group.js";
import GroupMember from "../models/GroupMember.js";
import Project from "../models/Project.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";

const gradeFromMark = (mark) => FinalSubmission.gradeFromMark(mark);

const canLeaderAccess = async (group, userId) => {
  const membership = await GroupMember.findOne({
    group: group._id,
    user: userId,
    role: "leader",
  });
  return Boolean(membership) || String(group.leader) === String(userId);
};

export default {
  // ═════════════════════════════════════════════════════════════════
  // LEADER: create a final submission
  // ═════════════════════════════════════════════════════════════════
  createSubmission: async (req, res, next) => {
    try {
      const {
        groupId,
        title,
        description = "",
        compiledItems = [],
        compiledOrder = "subtask-created",
      } = req.body;

      if (!groupId) {
        res.status(400);
        throw new Error("groupId is required");
      }

      const group = await Group.findById(groupId).populate(
        "project",
        "title course lecturer",
      );
      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }
      if (!group.project?.lecturer) {
        res.status(400);
        throw new Error("Group has no project lecturer attached");
      }

      const isLeader = await canLeaderAccess(group, req.user._id);
      if (!isLeader) {
        res.status(403);
        throw new Error("Only the group leader can submit");
      }

      // Block if there's already an open submission that hasn't been
      // sent back for redo.
      const existing = await FinalSubmission.findOne({
        group: group._id,
        status: { $in: ["submitted", "graded"] },
      });
      if (existing && !existing.redoRequested) {
        res.status(409);
        throw new Error(
          "A submission already exists for this group. Ask the lecturer for a redo to resubmit.",
        );
      }

      // If this is a resubmission, archive the previous version
      const previousVersions = [];
      if (existing) {
        previousVersions.push({
          title: existing.title,
          description: existing.description,
          compiledItems: existing.compiledItems,
          submittedAt: existing.submittedAt,
          marks: existing.marks,
          grade: existing.grade,
          lecturerFeedback: existing.lecturerFeedback,
        });
      }

      // Resolve subtask data so we can snapshot it into the submission
      const subtasks = Array.isArray(group.subtasks) ? group.subtasks : [];
      const subtaskById = new Map(subtasks.map((s) => [String(s._id), s]));

      const normalisedItems = compiledItems.map((item, index) => {
        const subtask = subtaskById.get(String(item.subtaskId));
        return {
          subtaskId: item.subtaskId,
          title: item.title ?? subtask?.title ?? "Untitled",
          content: item.content ?? subtask?.content ?? "",
          assigneeId: item.assigneeId ?? subtask?.assignee ?? null,
          assigneeName:
            item.assigneeName ??
            (typeof subtask?.assignee === "object"
              ? subtask.assignee.name
              : ""),
          status: subtask?.status ?? "done",
          completedAt: subtask?.completedAt ?? null,
          comments: item.comments ?? "",
          order:
            compiledOrder === "custom" ? Number(item.order ?? index) : index,
        };
      });

      if (!normalisedItems.length) {
        res.status(400);
        throw new Error("No compiled items to submit");
      }

      // ── Resubmission gate: every compiled subtask must be "done" ──
      const isResubmission = Boolean(existing && existing.redoRequested);
      if (isResubmission) {
        const notReady = normalisedItems.filter((item) => {
          const subtask = subtaskById.get(String(item.subtaskId));
          return subtask?.status !== "done";
        });
        if (notReady.length > 0) {
          res.status(400);
          throw new Error(
            `${notReady.length} compiled subtask${
              notReady.length === 1 ? "" : "s"
            } must be approved (status "done") before resubmitting. ` +
              `Review the revisions and approve them in the Review Queue first.`,
          );
        }
      }

      const submission = await FinalSubmission.create({
        group: group._id,
        project: group.project._id,
        lecturer: group.project.lecturer,
        leader: req.user._id,
        title: title ?? `${group.name} final submission`,
        description,
        compiledItems: normalisedItems,
        compiledOrder,
        status: "submitted",
        submittedAt: new Date(),
        resubmittedAt: existing ? new Date() : null,
        previousVersions,
      });

      // Notify the lecturer
      await Notification.create({
        user: group.project.lecturer,
        type: "submission",
        title: isResubmission
          ? `Resubmission from ${group.name}`
          : `New final submission from ${group.name}`,
        message: `${req.user.name ?? "A leader"} submitted "${submission.title}" for grading.`,
        link: `/lecturer/submissions/${submission._id}`,
        meta: {
          group: group._id,
          project: group.project._id,
          actor: req.user._id,
        },
      });

      res.status(201).json(submission);
    } catch (err) {
      next(err);
    }
  },

  // ═════════════════════════════════════════════════════════════════
  // LIST (role aware)
  // ═════════════════════════════════════════════════════════════════
  listSubmissions: async (req, res, next) => {
    try {
      const filter = {};
      if (req.query.status) filter.status = req.query.status;
      if (req.query.group) filter.group = req.query.group;
      if (req.query.project) filter.project = req.query.project;

      if (req.user.role === "lecturer") {
        filter.lecturer = req.user._id;
      } else {
        const memberships = await GroupMember.find({
          user: req.user._id,
          role: "leader",
        }).select("group");
        filter.group = { $in: memberships.map((m) => m.group) };
      }

      const submissions = await FinalSubmission.find(filter)
        .populate("group", "name code")
        .populate("project", "title course")
        .populate("leader", "name email")
        .populate("lecturer", "name email")
        .sort("-submittedAt");

      res.json(submissions);
    } catch (err) {
      next(err);
    }
  },

  // ═════════════════════════════════════════════════════════════════
  // GET one
  // ═════════════════════════════════════════════════════════════════
  getSubmission: async (req, res, next) => {
    try {
      const submission = await FinalSubmission.findById(req.params.id)
        .populate("group", "name code leader groupMembers")
        .populate("project", "title course deadline lecturer")
        .populate("leader", "name email")
        .populate("lecturer", "name email")
        .populate("compiledItems.assigneeId", "name email");

      if (!submission) {
        res.status(404);
        throw new Error("Submission not found");
      }

      const isLecturer =
        String(submission.lecturer._id) === String(req.user._id);
      const isLeader = String(submission.leader._id) === String(req.user._id);
      const isGroupMember = await GroupMember.findOne({
        group: submission.group._id,
        user: req.user._id,
      });

      if (!isLecturer && !isLeader && !isGroupMember) {
        res.status(403);
        throw new Error("Not authorized to view this submission");
      }

      res.json(submission);
    } catch (err) {
      next(err);
    }
  },

  // ═════════════════════════════════════════════════════════════════
  // LECTURER: grade (marks → grade auto-computed)
  // ═════════════════════════════════════════════════════════════════
  gradeSubmission: async (req, res, next) => {
    try {
      const { marks, lecturerFeedback = "" } = req.body;

      if (marks === undefined || marks === null) {
        res.status(400);
        throw new Error("marks is required");
      }
      const numericMarks = Number(marks);
      if (
        Number.isNaN(numericMarks) ||
        numericMarks < 0 ||
        numericMarks > 100
      ) {
        res.status(400);
        throw new Error("marks must be a number between 0 and 100");
      }

      const submission = await FinalSubmission.findById(req.params.id);
      if (!submission) {
        res.status(404);
        throw new Error("Submission not found");
      }
      if (String(submission.lecturer) !== String(req.user._id)) {
        res.status(403);
        throw new Error("Only the assigned lecturer can grade");
      }

      submission.marks = numericMarks;
      submission.grade = gradeFromMark(numericMarks);
      submission.lecturerFeedback = lecturerFeedback;
      submission.assessedAt = new Date();
      submission.assessedBy = req.user._id;
      // Status only downgrades to graded if it wasn't already in a redo state
      if (submission.status !== "redo-requested") {
        submission.status = "graded";
      }
      await submission.save();

      await Notification.create({
        user: submission.leader,
        type: "submission",
        title: `Final submission graded: ${submission.title}`,
        message: `Your submission received ${numericMarks}/100 (${submission.grade}).`,
        link: `/leader/submission`,
        meta: {
          group: submission.group,
          project: submission.project,
          actor: req.user._id,
        },
      });

      res.json(submission);
    } catch (err) {
      next(err);
    }
  },

  // ═════════════════════════════════════════════════════════════════
  // LECTURER: request a redo
  // Flips every compiled subtask back to "revision" so members can edit.
  // Grade and marks stay untouched.
  // ═════════════════════════════════════════════════════════════════
  requestRedo: async (req, res, next) => {
    try {
      const { feedback } = req.body;
      if (!feedback || !String(feedback).trim()) {
        res.status(400);
        throw new Error("Feedback is required when requesting a redo");
      }

      const submission = await FinalSubmission.findById(req.params.id);
      if (!submission) {
        res.status(404);
        throw new Error("Submission not found");
      }
      if (String(submission.lecturer) !== String(req.user._id)) {
        res.status(403);
        throw new Error("Only the assigned lecturer can request a redo");
      }

      // ── 1. Flip every compiled subtask back to "revision" ────────
      const group = await Group.findById(submission.group);
      if (!group) {
        res.status(404);
        throw new Error("Group not found for this submission");
      }

      const compiledIds = (submission.compiledItems ?? [])
        .map((item) => String(item.subtaskId))
        .filter(Boolean);

      const touchedSubtasks = [];
      for (const subtask of group.subtasks) {
        if (!compiledIds.includes(String(subtask._id))) continue;
        subtask.status = "revision";
        subtask.completedAt = null;
        subtask.revisionNote = feedback.trim();
        touchedSubtasks.push(subtask);
      }
      await group.save();

      // ── 2. Update the submission's redo flags ───────────────────
      submission.redoRequested = true;
      submission.redoFeedback = feedback.trim();
      submission.redoRequestedAt = new Date();
      submission.redoRequestedBy = req.user._id;
      submission.status = "redo-requested";
      await submission.save();

      // ── 3. Notify the leader ────────────────────────────────────
      await Notification.create({
        user: submission.leader,
        type: "submission",
        title: `Redo requested: ${submission.title}`,
        message: `The lecturer asked for a redo. Feedback: ${feedback.trim()}`,
        link: `/leader/submission`,
        meta: {
          group: submission.group,
          project: submission.project,
          actor: req.user._id,
        },
      });

      // ── 4. Notify every affected member ─────────────────────────
      const affectedAssigneeIds = [
        ...new Set(
          touchedSubtasks.map((s) => String(s.assignee ?? "")).filter(Boolean),
        ),
      ];

      if (affectedAssigneeIds.length) {
        await Notification.insertMany(
          affectedAssigneeIds.map((userId) => ({
            user: userId,
            type: "task",
            title: `Revision requested in ${group.name}`,
            message: `Your work was sent back for revision. ${feedback.trim()}`,
            link: `/student/tasks`,
            meta: {
              group: submission.group,
              project: submission.project,
              actor: req.user._id,
            },
          })),
        );
      }

      res.json({
        ...submission.toObject(),
        touchedSubtasks: touchedSubtasks.length,
      });
    } catch (err) {
      next(err);
    }
  },

  // ═════════════════════════════════════════════════════════════════
  // LECTURER: clear a redo (without resubmitting)
  // Resets subtasks back to "done" if they haven't already been
  // resubmitted (still in "revision").
  // ═════════════════════════════════════════════════════════════════
  clearRedo: async (req, res, next) => {
    try {
      const submission = await FinalSubmission.findById(req.params.id);
      if (!submission) {
        res.status(404);
        throw new Error("Submission not found");
      }
      if (String(submission.lecturer) !== String(req.user._id)) {
        res.status(403);
        throw new Error("Only the assigned lecturer can clear a redo");
      }

      // ── Reset subtasks that are still in "revision" back to "done" ─
      const group = await Group.findById(submission.group);
      if (group) {
        const compiledIds = (submission.compiledItems ?? [])
          .map((item) => String(item.subtaskId))
          .filter(Boolean);

        for (const subtask of group.subtasks) {
          if (!compiledIds.includes(String(subtask._id))) continue;
          if (subtask.status === "revision") {
            subtask.status = "done";
            subtask.completedAt = new Date();
            subtask.revisionNote = "";
          }
        }
        await group.save();
      }

      // ── Clear the redo flags ───────────────────────────────────
      submission.redoRequested = false;
      submission.redoFeedback = "";
      submission.redoRequestedAt = null;
      submission.redoRequestedBy = null;
      if (submission.marks !== null && submission.marks !== undefined) {
        submission.status = "graded";
      } else {
        submission.status = "submitted";
      }
      await submission.save();
      res.json(submission);
    } catch (err) {
      next(err);
    }
  },

  // ═════════════════════════════════════════════════════════════════
  // LEADER: delete their own submission (before grading)
  // ═════════════════════════════════════════════════════════════════
  deleteSubmission: async (req, res, next) => {
    try {
      const submission = await FinalSubmission.findById(req.params.id);
      if (!submission) {
        res.status(404);
        throw new Error("Submission not found");
      }
      const isLeader = String(submission.leader) === String(req.user._id);
      if (!isLeader) {
        res.status(403);
        throw new Error("Only the leader who submitted can delete");
      }
      if (submission.marks !== null) {
        res.status(400);
        throw new Error(
          "Cannot delete a graded submission. Ask the lecturer to clear the grade first.",
        );
      }

      await submission.deleteOne();
      res.json({ message: "Submission deleted" });
    } catch (err) {
      next(err);
    }
  },
};
