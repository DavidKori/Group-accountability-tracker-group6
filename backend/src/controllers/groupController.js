import Group from "../models/Group.js";
import GroupMember from "../models/GroupMember.js";
import Project from "../models/Project.js";
import Task from "../models/Task.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import mongoose from "mongoose";

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const toUserId = (value) => {
  if (!value) return null;

  if (value instanceof mongoose.Types.ObjectId) {
    return value;
  }

  const id = typeof value === "object" ? value._id : value;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new Error(`Invalid user ID: ${id}`);
  }

  return new mongoose.Types.ObjectId(id);
};

const uniqueIds = (ids) => [
  ...new Map(
    ids
      .filter(Boolean)
      .map(toUserId)
      .map((id) => [String(id), id]),
  ).values(),
];

const addGroupToUsers = async (groupId, userIds) => {
  const ids = uniqueIds(userIds);
  if (!ids.length) return;
  await User.updateMany(
    { _id: { $in: ids } },
    { $addToSet: { groups: groupId } },
  );
};

const removeGroupFromUsers = async (groupId, userIds) => {
  const ids = uniqueIds(userIds);
  if (!ids.length) return;
  await User.updateMany({ _id: { $in: ids } }, { $pull: { groups: groupId } });
};

const syncGroupMembers = async (groupId, memberIds, leaderId) => {
  const keep = uniqueIds([...memberIds, leaderId]);

  const stale = await GroupMember.find({
    group: groupId,
    user: { $nin: keep },
  }).select("user");
  await GroupMember.deleteMany({
    group: groupId,
    user: { $nin: keep },
  });
  await removeGroupFromUsers(
    groupId,
    stale.map((s) => s.user),
  );

  if (leaderId) {
    await GroupMember.updateOne(
      { group: groupId, user: leaderId },
      { $set: { role: "leader", joinedAt: new Date() } },
      { upsert: true },
    );
  }

  const plainMembers = keep.filter((id) => String(id) !== String(leaderId));
  if (plainMembers.length) {
    const ops = plainMembers.map((userId) => ({
      updateOne: {
        filter: { group: groupId, user: userId },
        update: { $setOnInsert: { role: "member", joinedAt: new Date() } },
        upsert: true,
      },
    }));
    await GroupMember.bulkWrite(ops);
  }

  await GroupMember.updateMany(
    {
      group: groupId,
      role: "leader",
      user: { $ne: leaderId },
    },
    { $set: { role: "member" } },
  );

  await addGroupToUsers(groupId, keep);
};

export default {
  // ── Create one or many groups ─────────────────────────────────────
  createGroup: async (req, res, next) => {
    try {
      const {
        name,
        project,
        members = 5,
        leader,
        code,
        initials,
        numberOfGroups = 1,
        groupLabelType = "alpha",
        singleGroup = true,
        leaderSelection = "random",
        memberSelection = "manual",
        groupMembers = [],
        task,
        due,
      } = req.body;

      // ── Resolve the project ──────────────────────────────────────
      let projDoc = null;
      if (project) {
        projDoc =
          (await Project.findById(project).catch(() => null)) ??
          (await Project.findOne({ title: project }));
      }
      if (!projDoc) {
        res.status(404);
        throw new Error("Project not found");
      }

      const actorId = req.user._id;
      const actorIsLecturer = req.user.role === "lecturer";
      const actorDoc = await User.findById(actorId).select("name");
      const actorName = actorDoc?.name ?? "A lecturer";

      const labelFor = (i) =>
        groupLabelType === "alpha"
          ? String.fromCharCode(65 + i)
          : String(i + 1);

      const createdGroups = [];

      // ═══════════════════════════════════════════════════════════════
      // MODE 1 — Single group
      // ═══════════════════════════════════════════════════════════════
      if (singleGroup) {
        const groupName = name;

        // ── Resolve the leader ──────────────────────────────────
        // Try to resolve a concrete leader id regardless of the mode
        // flag — the frontend sends leaderSelection: "manual" when a
        // leader is picked from the search box, but a concrete id in
        // `leader` is the stronger signal.
        let leaderDoc = null;
        const leaderRef = Array.isArray(leader) ? leader[0] : leader;
        if (leaderRef) {
          leaderDoc = await User.findById(toUserId(leaderRef)).catch(
            () => null,
          );
        }

        // Don't let the acting lecturer lead their own group
        if (
          leaderDoc &&
          leaderDoc.role === "lecturer" &&
          String(leaderDoc._id) === String(actorId)
        ) {
          leaderDoc = null;
        }

        const leaderId = leaderDoc?._id ?? null;

        // ── Resolve members ──────────────────────────────────────
        // Exclude the actor if they're a lecturer
        const chosenMemberIds = Array.isArray(groupMembers)
          ? groupMembers
              .filter(Boolean)
              .map((id) => toUserId(id))
              .filter(
                (id) => !(actorIsLecturer && String(id) === String(actorId)),
              )
          : [];

        const allMemberIds = uniqueIds(
          [...chosenMemberIds, leaderId].filter(Boolean),
        );

        // ── Create the group ─────────────────────────────────────
        const group = await Group.create({
          name: groupName,
          project: projDoc._id,
          leader: leaderId,
          groupMembers: allMemberIds,
          code,
          initials,
          numberOfGroups: 1,
          members: Number(members),
          groupLabelType,
          singleGroup: true,
          leaderSelection,
          memberSelection,
          task,
          due,
          active: true,
        });

        createdGroups.push(group);

        // ── Sync GroupMember docs and User.groups ────────────────
        await syncGroupMembers(group._id, chosenMemberIds, leaderId);

        // ── Add project + group to every member ──────────────────
        if (allMemberIds.length > 0) {
          await User.updateMany(
            { _id: { $in: allMemberIds } },
            { $addToSet: { project: projDoc._id, groups: group._id } },
          );
        }

        // ── PROMOTE THE LEADER'S ROLE ────────────────────────────
        // If the selected leader's User.role is "member", set it to
        // "leader". Also ensure their GroupMember doc says "leader".
        // Never demote a lecturer.
        if (leaderDoc && String(leaderId) !== String(actorId)) {
          if (leaderDoc.role === "member") {
            await User.updateOne(
              { _id: leaderId, role: "member" },
              { $set: { role: "leader" } },
            );
            leaderDoc.role = "leader";
          }

          await GroupMember.updateOne(
            { group: group._id, user: leaderId },
            { $set: { role: "leader", joinedAt: new Date() } },
            { upsert: true },
          );
        }

        // ── Notifications ────────────────────────────────────────
        const memberDocs = await User.find({
          _id: { $in: allMemberIds },
        }).select("name");
        const leaderName = leaderDoc?.name ?? "no leader yet";
        const memberNames = memberDocs
          .filter((m) => String(m._id) !== String(leaderId))
          .map((m) => m.name)
          .filter(Boolean);

        const message =
          `You were added to group "${groupName}"` +
          (projDoc.title ? ` for project "${projDoc.title}"` : "") +
          ` by ${actorName}. Leader: ${leaderName}. Members: ${
            memberNames.join(", ") || "none"
          }.`;

        if (allMemberIds.length > 0) {
          await Notification.insertMany(
            allMemberIds.map((userId) => ({
              user: userId,
              type: "group",
              title: `Added to group ${groupName}`,
              message,
              link: `/groups/${group._id}`,
              meta: {
                actor: actorId,
                group: group._id,
                project: projDoc._id,
                leader: leaderId,
                members: allMemberIds,
              },
            })),
          );
        }

        await Notification.create({
          user: actorId,
          type: "group",
          title: `Group ${groupName} created`,
          message: `You created group "${groupName}" with ${
            allMemberIds.length
          } member${allMemberIds.length === 1 ? "" : "s"}${
            leaderId ? "" : " (no leader assigned yet)"
          }.`,
          link: `/groups/${group._id}`,
          meta: {
            actor: actorId,
            group: group._id,
            project: projDoc._id,
            leader: leaderId,
            members: allMemberIds,
          },
        });

        return res.status(201).json(group);
      }

      // ═══════════════════════════════════════════════════════════════
      // MODE 2 — Multiple groups
      // ═══════════════════════════════════════════════════════════════
      const eligibleStudents = await User.find({
        role: { $in: ["member", "leader"] },
        isActive: true,
        _id: { $ne: actorId },
        project: { $ne: projDoc._id },
      }).select("name studentId role");

      const assignedAcrossGroups = new Set();
      const groupCount = Math.max(1, Number(numberOfGroups));

      for (let g = 0; g < groupCount; g++) {
        const suffix = ` ${labelFor(g)}`;
        const groupName = `${name}${suffix}`;

        // ── Leader (manual index or random) ──────────────────────
        let leaderDoc = null;
        if (
          leaderSelection === "manual" &&
          Array.isArray(leader) &&
          leader[g]
        ) {
          leaderDoc = await User.findById(toUserId(leader[g]));
        }
        if (!leaderDoc) {
          const pool = eligibleStudents.filter(
            (s) => !assignedAcrossGroups.has(String(s._id)),
          );
          if (pool.length > 0) {
            leaderDoc = pool[Math.floor(Math.random() * pool.length)];
          }
        }

        const leaderId = leaderDoc?._id ?? null;

        // ── Members (random from remaining pool) ─────────────────
        const pool = eligibleStudents.filter(
          (s) =>
            !assignedAcrossGroups.has(String(s._id)) &&
            String(s._id) !== String(leaderId),
        );
        const count = Math.max(0, Number(members));
        const picked = shuffle(pool).slice(0, count);
        const chosenMemberIds = picked.map((s) => s._id);

        const allMemberIds = uniqueIds(
          [...chosenMemberIds, leaderId].filter(Boolean),
        );

        const group = await Group.create({
          name: groupName,
          project: projDoc._id,
          leader: leaderId,
          groupMembers: allMemberIds,
          code,
          initials,
          numberOfGroups: groupCount,
          members: Number(members),
          groupLabelType,
          singleGroup: false,
          leaderSelection,
          memberSelection,
          task,
          due,
          active: true,
        });

        createdGroups.push(group);

        allMemberIds.forEach((id) => assignedAcrossGroups.add(String(id)));

        await syncGroupMembers(group._id, chosenMemberIds, leaderId);

        if (allMemberIds.length > 0) {
          await User.updateMany(
            { _id: { $in: allMemberIds } },
            { $addToSet: { project: projDoc._id, groups: group._id } },
          );
        }

        // ── PROMOTE THE LEADER'S ROLE ────────────────────────────
        if (leaderDoc && String(leaderId) !== String(actorId)) {
          if (leaderDoc.role === "member") {
            await User.updateOne(
              { _id: leaderId, role: "member" },
              { $set: { role: "leader" } },
            );
            leaderDoc.role = "leader";
          }

          await GroupMember.updateOne(
            { group: group._id, user: leaderId },
            { $set: { role: "leader", joinedAt: new Date() } },
            { upsert: true },
          );
        }

        // ── Notifications ────────────────────────────────────────
        const memberDocs = await User.find({
          _id: { $in: allMemberIds },
        }).select("name");
        const leaderName = leaderDoc?.name ?? "no leader yet";
        const memberNames = memberDocs
          .filter((m) => String(m._id) !== String(leaderId))
          .map((m) => m.name)
          .filter(Boolean);

        const message =
          `You were added to group "${groupName}"` +
          (projDoc.title ? ` for project "${projDoc.title}"` : "") +
          ` by ${actorName}. Leader: ${leaderName}. Members: ${
            memberNames.join(", ") || "none"
          }.`;

        if (allMemberIds.length > 0) {
          await Notification.insertMany(
            allMemberIds.map((userId) => ({
              user: userId,
              type: "group",
              title: `Added to group ${groupName}`,
              message,
              link: `/groups/${group._id}`,
              meta: {
                actor: actorId,
                group: group._id,
                project: projDoc._id,
                leader: leaderId,
                members: allMemberIds,
              },
            })),
          );
        }
      }

      await Notification.create({
        user: actorId,
        type: "group",
        title: `${createdGroups.length} group${
          createdGroups.length === 1 ? "" : "s"
        } created`,
        message: `You created ${createdGroups.length} groups for project "${projDoc.title}".`,
        link: `/groups`,
        meta: {
          actor: actorId,
          project: projDoc._id,
          members: [],
        },
      });

      return res.status(201).json(createdGroups);
    } catch (err) {
      next(err);
    }
  },

  // ── List groups scoped by role ────────────────────────────────────
  listGroups: async (req, res, next) => {
    console.log(req.user.role);
    try {
      const filter = {};

      if (req.query.project) {
        filter.project = req.query.project;
      }

      if (req.user.role !== "lecturer") {
        filter._id = { $in: req.user.groups || [] };
      }

      const groups = await Group.find(filter)
        .populate("leader", "name email studentId")
        .populate("groupMembers", "name email studentId role")
        .populate("project", "title course deadline description")
        .sort("-createdAt");

      const groupIds = groups.map((g) => g._id);

      const myMemberships = await GroupMember.find({
        user: req.user._id,
        group: { $in: groupIds },
      });

      const roleByGroup = Object.fromEntries(
        myMemberships.map((m) => [String(m.group), m.role]),
      );

      const enriched = groups.map((g) => ({
        ...g.toObject(),
        myRole: roleByGroup[String(g._id)] ?? null,
      }));

      res.json(enriched);
    } catch (err) {
      next(err);
    }
  },

  getGroup: async (req, res, next) => {
    try {
      const group = await Group.findById(req.params.id)
        .populate({
          path: "subtasks.assignee",
          model: "User",
          select: "name email studentId avatar",
        })
        .populate({
          path: "subtasks.createdBy",
          model: "User",
          select: "name email",
        })
        .populate("leader", "name email studentId")
        .populate("groupMembers", "name email studentId role")
        .populate({
          path: "project",
          select: "title course deadline description lecturer",
          populate: { path: "lecturer", select: "name email" },
        });

      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }

      const membership = await GroupMember.findOne({
        group: group._id,
        user: req.user._id,
      });

      const subtasks = group.subtasks ?? [];
      const total = subtasks.length;
      const done = subtasks.filter((s) => s.status === "done").length;
      const inProgress = subtasks.filter(
        (s) => s.status === "in-progress",
      ).length;
      const inReview = subtasks.filter((s) => s.status === "in-review").length;
      const todo = subtasks.filter((s) => s.status === "todo").length;
      const revision = subtasks.filter((s) => s.status === "revision").length;

      res.json({
        ...group.toObject(),
        myRole: membership?.role ?? null,
        subtaskStats: {
          total,
          done,
          inProgress,
          inReview,
          todo,
          revision,
          progress: total ? Math.round((done / total) * 100) : 0,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  updateGroup: async (req, res, next) => {
    try {
      const group = await Group.findById(req.params.id);

      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }

      const membership = await GroupMember.findOne({
        group: group._id,
        user: req.user._id,
      });

      const isLecturer = req.user.role === "lecturer";
      const isLeader = membership?.role === "leader";

      if (!isLecturer && !isLeader) {
        res.status(403);
        throw new Error("Not authorized to update this group");
      }

      const allowed = [
        "name",
        "code",
        "task",
        "due",
        "flagged",
        "ready",
        "leader",
        "settings",
        "active",
        "content",
      ];

      const updates = {};

      for (const k of allowed) {
        if (req.body[k] !== undefined) {
          updates[k] = req.body[k];
        }
      }

      const leaderId = updates.leader ? toUserId(updates.leader) : null;

      if (leaderId) {
        const newLeader = await User.findById(leaderId);

        if (!newLeader) {
          res.status(404);
          throw new Error("Selected leader does not exist");
        }
      }

      const update = leaderId
        ? {
            ...updates,
            leader: leaderId,
            $addToSet: {
              groupMembers: leaderId,
            },
          }
        : updates;

      const updated = await Group.findByIdAndUpdate(group._id, update, {
        new: true,
        runValidators: true,
      })
        .populate("leader", "name email studentId")
        .populate("groupMembers", "name email studentId role");

      if (leaderId && String(leaderId) !== String(group.leader)) {
        const memberIds = updated.groupMembers.map((m) => m._id);

        await syncGroupMembers(group._id, memberIds, leaderId);

        await User.updateOne({ _id: leaderId }, { $set: { role: "leader" } });
      }

      res.json(updated);
    } catch (err) {
      next(err);
    }
  },

  deleteGroup: async (req, res, next) => {
    try {
      const group = await Group.findById(req.params.id);
      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }
      const project = await Project.findById(group.project);
      const isOwner =
        project && String(project.lecturer) === String(req.user._id);
      if (req.user.role !== "lecturer" && !isOwner) {
        res.status(403);
        throw new Error("Not authorized to archive this group");
      }

      group.active = false;
      group.flagged = true;
      await group.save();
      res.json(group);
    } catch (err) {
      next(err);
    }
  },

  // ── Member management ─────────────────────────────────────────────
  addMember: async (req, res, next) => {
    try {
      const { userId } = req.body;
      const group = await Group.findById(req.params.id);
      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }
      const membership = await GroupMember.findOne({
        group: group._id,
        user: req.user._id,
      });
      const isLecturer = req.user.role === "lecturer";
      const isLeader = membership?.role === "leader";
      if (!isLecturer && !isLeader) {
        res.status(403);
        throw new Error("Only the leader or lecturer can add members");
      }

      const newUser = userId ? await User.findById(userId).select("_id") : null;
      if (!newUser) {
        res.status(404);
        throw new Error("User not found");
      }

      if (!group.groupMembers.some((m) => String(m) === String(userId))) {
        group.groupMembers.push(userId);
        await group.save();
      }

      await GroupMember.updateOne(
        { group: group._id, user: userId },
        { $setOnInsert: { role: "member", joinedAt: new Date() } },
        { upsert: true },
      );

      await User.updateOne(
        { _id: userId },
        { $addToSet: { project: group.project, groups: group._id } },
      );

      await Notification.create({
        user: userId,
        type: "group",
        title: `Added to ${group.name}`,
        message: `You were added to group "${group.name}".`,
        link: `/groups/${group._id}`,
        meta: { group: group._id, project: group.project, actor: req.user._id },
      });

      const populated = await Group.findById(group._id)
        .populate("leader", "name email studentId")
        .populate("groupMembers", "name email studentId role");
      res.json(populated);
    } catch (err) {
      next(err);
    }
  },

  removeMember: async (req, res, next) => {
    try {
      const { id: groupId, userId } = req.params;
      const group = await Group.findById(groupId);
      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }
      const membership = await GroupMember.findOne({
        group: groupId,
        user: req.user._id,
      });
      const isLecturer = req.user.role === "lecturer";
      const isLeader = membership?.role === "leader";
      if (!isLecturer && !isLeader) {
        res.status(403);
        throw new Error("Only the leader or lecturer can remove members");
      }

      group.groupMembers = group.groupMembers.filter(
        (m) => String(m) !== String(userId),
      );
      if (String(group.leader) === String(userId)) {
        group.leader = group.groupMembers[0] ?? null;
      }
      await group.save();

      await GroupMember.deleteOne({ group: groupId, user: userId });

      if (group.leader) {
        await GroupMember.updateOne(
          { group: groupId, user: group.leader },
          { $set: { role: "leader" } },
          { upsert: true },
        );
      }

      const stillInProject = await Group.exists({
        project: group.project,
        _id: { $ne: group._id },
        active: true,
        groupMembers: userId,
      });
      await User.updateOne(
        { _id: userId },
        {
          $pull: {
            groups: group._id,
            ...(stillInProject ? {} : { project: group.project }),
          },
        },
      );

      const populated = await Group.findById(groupId)
        .populate("leader", "name email studentId")
        .populate("groupMembers", "name email studentId role");
      res.json(populated);
    } catch (err) {
      next(err);
    }
  },

  // ── Subtask CRUD ────────────────────────────────────────────────────
  listSubtasks: async (req, res, next) => {
    try {
      const group = await Group.findById(req.params.id)
        .populate("subtasks.assignee", "name email studentId avatar")
        .populate("subtasks.createdBy", "name email");
      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }
      res.json(group.subtasks ?? []);
    } catch (err) {
      next(err);
    }
  },

  createSubtask: async (req, res, next) => {
    try {
      const group = await Group.findById(req.params.id);
      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }
      const membership = await GroupMember.findOne({
        group: group._id,
        user: req.user._id,
      });
      if (membership?.role !== "leader" && req.user.role !== "lecturer") {
        res.status(403);
        throw new Error("Only the group leader can create subtasks");
      }

      const {
        title,
        description,
        assignee,
        priority,
        dueDate,
        content,
        status,
      } = req.body;
      if (!title) {
        res.status(400);
        throw new Error("Subtask title is required");
      }

      const subtask = {
        title,
        description: description ?? "",
        assignee: assignee ?? null,
        createdBy: req.user._id,
        priority: priority ?? "medium",
        dueDate: dueDate ? new Date(dueDate) : null,
        content: content ?? "",
        status: status ?? "todo",
      };

      group.subtasks.push(subtask);
      await group.save();

      const created = group.subtasks[group.subtasks.length - 1];

      if (assignee) {
        await Notification.create({
          user: assignee,
          type: "task",
          title: `New subtask in ${group.name}`,
          message: `You were assigned "${title}" in group "${group.name}".`,
          link: `/groups/${group._id}`,
          meta: {
            group: group._id,
            project: group.project,
            actor: req.user._id,
          },
        });
      }

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  },

  updateSubtask: async (req, res, next) => {
    try {
      const { id: groupId, subtaskId } = req.params;
      const group = await Group.findById(groupId);
      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }
      const subtask = group.subtasks.id(subtaskId);
      if (!subtask) {
        res.status(404);
        throw new Error("Subtask not found");
      }

      const membership = await GroupMember.findOne({
        group: groupId,
        user: req.user._id,
      });
      const isLeader = membership?.role === "leader";
      const isAssignee = String(subtask.assignee) === String(req.user._id);
      const isLecturer = req.user.role === "lecturer";

      if (!isLeader && !isAssignee && !isLecturer) {
        res.status(403);
        throw new Error("Not authorized to update this subtask");
      }

      const leaderFields = [
        "title",
        "description",
        "assignee",
        "priority",
        "dueDate",
        "comment",
      ];
      const workerFields = ["content", "status"];

      const updates = {};

      if (isLeader || isLecturer) {
        for (const k of leaderFields) {
          if (req.body[k] !== undefined) updates[k] = req.body[k];
        }
      }

      for (const k of workerFields) {
        if (req.body[k] !== undefined) updates[k] = req.body[k];
      }

      if (isAssignee && !isLeader && !isLecturer && updates.status === "done") {
        res.status(403);
        throw new Error("Only the group leader can mark a subtask as done");
      }

      for (const [key, value] of Object.entries(updates)) {
        subtask[key] = value;
      }

      if (updates.status === "done" && !subtask.completedAt) {
        subtask.completedAt = new Date();
        subtask.revisionNote = "";
      }
      if (updates.status && updates.status !== "done") {
        subtask.completedAt = null;
      }

      await group.save();

      if (
        updates.status === "in-review" &&
        isAssignee &&
        !isLeader &&
        group.leader
      ) {
        await Notification.create({
          user: group.leader,
          type: "submission",
          title: `Work submitted in ${group.name}`,
          message: `${req.user.name ?? "A member"} submitted "${subtask.title}" for review.`,
          link: `/groups/${group._id}`,
          meta: {
            group: group._id,
            project: group.project,
            actor: req.user._id,
          },
        });
      }

      const populated = await Group.findById(groupId)
        .populate("subtasks.assignee", "name email studentId avatar")
        .populate("subtasks.createdBy", "name email");

      const updated = populated.subtasks.id(subtaskId);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },

  deleteSubtask: async (req, res, next) => {
    try {
      const { id: groupId, subtaskId } = req.params;
      const group = await Group.findById(groupId);
      if (!group) {
        res.status(404);
        throw new Error("Group not found");
      }
      const membership = await GroupMember.findOne({
        group: groupId,
        user: req.user._id,
      });
      if (membership?.role !== "leader" && req.user.role !== "lecturer") {
        res.status(403);
        throw new Error("Only the group leader can delete subtasks");
      }

      group.subtasks = group.subtasks.filter(
        (s) => String(s._id) !== String(subtaskId),
      );
      await group.save();
      res.json({ message: "Subtask deleted" });
    } catch (err) {
      next(err);
    }
  },

  // ── Top-level subtask routes ─────────────────────────────────────
  findSubtaskContext: async (groupIdOrSubtaskId) => {
    let group = await Group.findOne({
      "subtasks._id": groupIdOrSubtaskId,
    });
    return group;
  },

  getSubtaskById: async (req, res, next) => {
    try {
      const { subtaskId } = req.params;
      const group = await Group.findOne({ "subtasks._id": subtaskId })
        .populate("subtasks.assignee", "name email studentId avatar")
        .populate("subtasks.createdBy", "name email")
        .populate("leader", "name email studentId")
        .populate("project", "title course");

      if (!group) {
        res.status(404);
        throw new Error("Subtask not found");
      }

      const subtask = group.subtasks.id(subtaskId);
      res.json({
        ...subtask.toObject(),
        groupId: group._id,
        groupName: group.name,
        groupCode: group.code,
        groupLeaderId: group.leader?._id,
        project: group.project,
      });
    } catch (err) {
      next(err);
    }
  },

  updateSubtaskById: async (req, res, next) => {
    try {
      const { subtaskId } = req.params;
      const group = await Group.findOne({ "subtasks._id": subtaskId });

      if (!group) {
        res.status(404);
        throw new Error("Subtask not found");
      }

      const subtask = group.subtasks.id(subtaskId);
      if (!subtask) {
        res.status(404);
        throw new Error("Subtask not found");
      }

      const membership = await GroupMember.findOne({
        group: group._id,
        user: req.user._id,
      });
      const isLeader = membership?.role === "leader";
      const isAssignee = String(subtask.assignee) === String(req.user._id);
      const isLecturer = req.user.role === "lecturer";

      if (!isLeader && !isAssignee && !isLecturer) {
        res.status(403);
        throw new Error("Not authorized to update this subtask");
      }

      const leaderFields = [
        "title",
        "description",
        "assignee",
        "priority",
        "dueDate",
        "comment",
      ];
      const workerFields = ["content", "status"];

      const updates = {};
      if (isLeader || isLecturer) {
        for (const k of leaderFields) {
          if (req.body[k] !== undefined) updates[k] = req.body[k];
        }
      }
      for (const k of workerFields) {
        if (req.body[k] !== undefined) updates[k] = req.body[k];
      }

      if (isAssignee && !isLeader && !isLecturer && updates.status === "done") {
        res.status(403);
        throw new Error("Only the group leader can mark a subtask as done");
      }

      for (const [key, value] of Object.entries(updates)) {
        subtask[key] = value;
      }

      if (updates.status === "done" && !subtask.completedAt) {
        subtask.completedAt = new Date();
        subtask.revisionNote = "";
      }
      if (updates.status && updates.status !== "done") {
        subtask.completedAt = null;
      }

      await group.save();

      if (
        updates.status === "in-review" &&
        isAssignee &&
        !isLeader &&
        group.leader
      ) {
        await Notification.create({
          user: group.leader,
          type: "submission",
          title: `Work submitted in ${group.name}`,
          message: `${req.user.name ?? "A member"} submitted "${subtask.title}" for review.`,
          link: `/groups/${group._id}`,
          meta: {
            group: group._id,
            project: group.project,
            actor: req.user._id,
          },
        });
      }

      const populated = await Group.findById(group._id)
        .populate("subtasks.assignee", "name email studentId avatar")
        .populate("subtasks.createdBy", "name email");

      const updated = populated.subtasks.id(subtaskId);
      res.json({
        ...updated.toObject(),
        groupId: group._id,
        groupName: group.name,
        groupCode: group.code,
        groupLeaderId: group.leader,
      });
    } catch (err) {
      next(err);
    }
  },
};
