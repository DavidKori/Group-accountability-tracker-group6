import { useMemo, useState } from "react";
import { Badge, Button, Icon, PageTitle } from "../components/LecturerUI.jsx";

const formatDate = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
};

const formatStamp = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

const STATUS_LABEL = {
  submitted: "Ready to assess",
  "redo-requested": "Changes requested",
  graded: "Assessed",
};

const STATUS_TONE = {
  submitted: "slate",
  "redo-requested": "amber",
  graded: "blue",
};

const FILTER_TO_STATUS = {
  All: null,
  "Ready to assess": "submitted",
  "Changes requested": "redo-requested",
  Assessed: "graded",
};

const groupNameOf = (s) =>
  s.group && typeof s.group === "object" ? (s.group.name ?? "Group") : "Group";

const groupCodeOf = (s) =>
  s.group && typeof s.group === "object" ? (s.group.code ?? "") : "";

const leaderNameOf = (s) =>
  s.leader && typeof s.leader === "object"
    ? (s.leader.name ?? "Leader")
    : "Leader";

const projectTitleOf = (s) =>
  s.project && typeof s.project === "object" ? (s.project.title ?? "") : "";

const itemCountOf = (s) =>
  Array.isArray(s.compiledItems) ? s.compiledItems.length : 0;

export default function SubmissionsPage({ open, submissions = [], onRefresh }) {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    await onRefresh?.();
    setRefreshing(false);
  };

  const list = useMemo(() => {
    const arr = Array.isArray(submissions) ? [...submissions] : [];
    return arr.sort(
      (a, b) => new Date(b.submittedAt ?? 0) - new Date(a.submittedAt ?? 0),
    );
  }, [submissions]);

  const byStatus = useMemo(() => {
    const wanted = FILTER_TO_STATUS[filter];
    if (!wanted) return list;
    return list.filter((s) => s.status === wanted);
  }, [list, filter]);

  const shown = useMemo(() => {
    if (!search.trim()) return byStatus;
    const q = search.trim().toLowerCase();
    return byStatus.filter((s) => {
      return (
        groupNameOf(s).toLowerCase().includes(q) ||
        leaderNameOf(s).toLowerCase().includes(q) ||
        projectTitleOf(s).toLowerCase().includes(q) ||
        String(s.title ?? "")
          .toLowerCase()
          .includes(q)
      );
    });
  }, [byStatus, search]);

  const counts = useMemo(
    () => ({
      All: list.length,
      "Ready to assess": list.filter((s) => s.status === "submitted").length,
      "Changes requested": list.filter((s) => s.status === "redo-requested")
        .length,
      Assessed: list.filter((s) => s.status === "graded").length,
    }),
    [list],
  );

  const handleOpen = (submission) => {
    open("finalSubmission", submission);
  };

  return (
    <>
      <PageTitle
        eyebrow="ASSESSMENT WORKSPACE"
        title="Final submissions"
        description="Grade compiled group deliverables and request redos when work doesn't meet the brief."
      >
        <Button kind="secondary" onClick={refresh} disabled={refreshing}>
          <Icon name="history" /> {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
      </PageTitle>

      <div className="t-submission-tabs">
        {["All", "Ready to assess", "Changes requested", "Assessed"].map(
          (label) => (
            <button
              key={label}
              className={filter === label ? "active" : ""}
              onClick={() => setFilter(label)}
            >
              {label}
              <b>{counts[label] ?? 0}</b>
            </button>
          ),
        )}
      </div>

      <div style={{ marginBottom: 14 }}>
        <div style={{ position: "relative", maxWidth: 360 }}>
          <Icon
            name="search"
            size={16}
            style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
              color: "#8b9199",
            }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by group, leader, or title…"
            style={{
              width: "100%",
              padding: "10px 12px 10px 34px",
              background: "#f4f6f8",
              border: "1px solid transparent",
              borderRadius: 9,
              outline: "none",
              fontSize: 13,
            }}
          />
        </div>
      </div>

      <section className="t-card t-submission-list">
        {shown.length === 0 && (
          <p className="t-empty-copy" style={{ padding: 18 }}>
            {filter === "All"
              ? search
                ? `No submissions match "${search}".`
                : "No final submissions yet."
              : `No submissions in "${filter}".`}
          </p>
        )}

        {shown.map((item) => {
          const groupName = groupNameOf(item);
          const groupCode = groupCodeOf(item);
          const leaderName = leaderNameOf(item);
          const projectTitle = projectTitleOf(item);
          const itemCount = itemCountOf(item);
          const hasMarks = item.marks !== null && item.marks !== undefined;
          const isGraded = item.status === "graded";
          const isRedo = item.status === "redo-requested";
          const statusLabel = STATUS_LABEL[item.status] ?? item.status;

          return (
            <article key={item._id}>
              <span className="t-file-mark">
                <Icon name="file" />
              </span>

              <div>
                <div>
                  <Badge tone={STATUS_TONE[item.status] ?? "slate"}>
                    {statusLabel}
                  </Badge>
                  <small>{formatStamp(item.submittedAt)}</small>
                  {item.resubmittedAt && (
                    <small style={{ marginLeft: 8, color: "#94600e" }}>
                      Resubmitted
                    </small>
                  )}
                </div>

                <h2>{groupName}</h2>
                <p>
                  {item.title ?? "Final submission"}
                  {projectTitle ? ` · ${projectTitle}` : ""}
                </p>

                <footer>
                  <span>
                    <Icon name="users" size={14} /> Led by {leaderName}
                  </span>
                  <span>
                    <Icon name="file" size={14} /> {itemCount} compiled item
                    {itemCount === 1 ? "" : "s"}
                  </span>
                  {hasMarks && (
                    <span>
                      <Icon name="check" size={14} /> Score: {item.marks}/100
                      {item.grade ? ` (${item.grade})` : ""}
                    </span>
                  )}
                  {groupCode && (
                    <span>
                      <Icon name="folder" size={14} /> {groupCode}
                    </span>
                  )}
                </footer>

                {isRedo && item.redoFeedback && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: 8,
                      background: "#fff9e6",
                      border: "1px solid #f0e2b6",
                      borderRadius: 6,
                      fontSize: 12,
                      color: "#5f5024",
                    }}
                  >
                    <b>Redo feedback:</b> {item.redoFeedback}
                  </div>
                )}
              </div>

              <Button
                kind={isGraded ? "secondary" : "primary"}
                onClick={() => handleOpen(item)}
              >
                {isGraded
                  ? "Review assessment"
                  : isRedo
                    ? "View redo request"
                    : "Grade submission"}{" "}
                <Icon name="arrow" size={15} />
              </Button>
            </article>
          );
        })}
      </section>
    </>
  );
}

// import { useEffect, useMemo, useState } from "react";
// import { Badge, Button, Icon, PageTitle } from "../components/LecturerUI.jsx";
// import api from "../api/axios.js";
// import { useSubmission } from "../context/submissionContext.jsx";

// const unwrap = (data, key) => {
//   const value = Array.isArray(data)
//     ? data
//     : (data?.[key] ?? data?.data ?? data?.items);
//   return Array.isArray(value) ? value : [];
// };

// const formatDate = (value) => {
//   if (!value) return "—";
//   const d = new Date(value);
//   return Number.isNaN(d.getTime())
//     ? "—"
//     : d.toLocaleDateString("en-GB", {
//         day: "numeric",
//         month: "short",
//         year: "numeric",
//       });
// };

// const formatStamp = (value) => {
//   if (!value) return "—";
//   const d = new Date(value);
//   return Number.isNaN(d.getTime())
//     ? "—"
//     : d.toLocaleString("en-US", {
//         month: "short",
//         day: "numeric",
//         hour: "numeric",
//         minute: "2-digit",
//       });
// };

// // FinalSubmission status → display label
// const STATUS_LABEL = {
//   submitted: "Ready to assess",
//   "redo-requested": "Changes requested",
//   graded: "Assessed",
// };

// const STATUS_TONE = {
//   submitted: "slate",
//   "redo-requested": "amber",
//   graded: "blue",
// };

// // Filters use the display labels; map back to backend status
// const FILTER_TO_STATUS = {
//   All: null,
//   "Ready to assess": "submitted",
//   "Changes requested": "redo-requested",
//   Assessed: "graded",
// };

// const groupNameOf = (submission) => {
//   if (submission.group && typeof submission.group === "object") {
//     return submission.group.name ?? "Group";
//   }
//   return "Group";
// };

// const groupCodeOf = (submission) => {
//   if (submission.group && typeof submission.group === "object") {
//     return submission.group.code ?? "";
//   }
//   return "";
// };

// const leaderNameOf = (submission) => {
//   if (submission.leader && typeof submission.leader === "object") {
//     return submission.leader.name ?? "Leader";
//   }
//   return "Leader";
// };

// const projectTitleOf = (submission) => {
//   if (submission.project && typeof submission.project === "object") {
//     return submission.project.title ?? "";
//   }
//   return "";
// };

// const itemCountOf = (submission) =>
//   Array.isArray(submission.compiledItems) ? submission.compiledItems.length : 0;

// export default function SubmissionsPage({ open }) {
//   const {
//     submissions,
//     setSubmissions,
//     setSubmission,
//     setSelectedSubmission,
//     loading,
//     setLoading,
//   } = useSubmission();

//   const [filter, setFilter] = useState("All");
//   const [search, setSearch] = useState("");
//   const [error, setError] = useState("");
//   const [refreshing, setRefreshing] = useState(false);

//   // Load the lecturer's final submissions
//   const loadSubmissions = async () => {
//     setLoading?.(true);
//     setError("");
//     try {
//       const response = await api.get("/final-submissions");
//       const list = unwrap(response.data, "submissions");
//       setSubmissions?.(list);
//     } catch (err) {
//       setError(
//         err.response?.data?.message ||
//           err.message ||
//           "Failed to load submissions",
//       );
//       setSubmissions?.([]);
//     } finally {
//       setLoading?.(false);
//     }
//   };

//   useEffect(() => {
//     loadSubmissions();
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, []);

//   const refresh = async () => {
//     setRefreshing(true);
//     await loadSubmissions();
//     setRefreshing(false);
//   };

//   // Sort newest first
//   const list = useMemo(() => {
//     const arr = Array.isArray(submissions) ? [...submissions] : [];
//     return arr.sort(
//       (a, b) => new Date(b.submittedAt ?? 0) - new Date(a.submittedAt ?? 0),
//     );
//   }, [submissions]);

//   // Filter by status
//   const byStatus = useMemo(() => {
//     const wanted = FILTER_TO_STATUS[filter];
//     if (!wanted) return list;
//     return list.filter((s) => s.status === wanted);
//   }, [list, filter]);

//   // Filter by search
//   const shown = useMemo(() => {
//     if (!search.trim()) return byStatus;
//     const q = search.trim().toLowerCase();
//     return byStatus.filter((s) => {
//       const groupName = groupNameOf(s).toLowerCase();
//       const leaderName = leaderNameOf(s).toLowerCase();
//       const projectTitle = projectTitleOf(s).toLowerCase();
//       const title = String(s.title ?? "").toLowerCase();
//       return (
//         groupName.includes(q) ||
//         leaderName.includes(q) ||
//         projectTitle.includes(q) ||
//         title.includes(q)
//       );
//     });
//   }, [byStatus, search]);

//   // Counts for the filter tabs
//   const counts = useMemo(
//     () => ({
//       All: list.length,
//       "Ready to assess": list.filter((s) => s.status === "submitted").length,
//       "Changes requested": list.filter((s) => s.status === "redo-requested")
//         .length,
//       Assessed: list.filter((s) => s.status === "graded").length,
//     }),
//     [list],
//   );

//   const handleOpen = (submission) => {
//     setSelectedSubmission?.(submission);
//     setSubmission?.(submission);
//     open("finalSubmission", submission);
//   };

//   return (
//     <>
//       <PageTitle
//         eyebrow="ASSESSMENT WORKSPACE"
//         title="Final submissions"
//         description="Grade compiled group deliverables and request redos when work doesn't meet the brief."
//       >
//         <Button
//           kind="secondary"
//           onClick={refresh}
//           disabled={refreshing || loading}
//         >
//           <Icon name="history" /> {refreshing ? "Refreshing…" : "Refresh"}
//         </Button>
//       </PageTitle>

//       {error && <p className="t-error">{error}</p>}

//       {/* Status filter tabs */}
//       <div className="t-submission-tabs">
//         {["All", "Ready to assess", "Changes requested", "Assessed"].map(
//           (label) => (
//             <button
//               key={label}
//               className={filter === label ? "active" : ""}
//               onClick={() => setFilter(label)}
//             >
//               {label}
//               <b>{counts[label] ?? 0}</b>
//             </button>
//           ),
//         )}
//       </div>

//       {/* Search */}
//       <div style={{ marginBottom: 14 }}>
//         <div
//           style={{
//             position: "relative",
//             maxWidth: 360,
//           }}
//         >
//           <Icon
//             name="search"
//             size={16}
//             style={{
//               position: "absolute",
//               left: 10,
//               top: "50%",
//               transform: "translateY(-50%)",
//               color: "#8b9199",
//             }}
//           />
//           <input
//             type="text"
//             value={search}
//             onChange={(e) => setSearch(e.target.value)}
//             placeholder="Search by group, leader, or title…"
//             style={{
//               width: "100%",
//               padding: "10px 12px 10px 34px",
//               background: "#f4f6f8",
//               border: "1px solid transparent",
//               borderRadius: 9,
//               outline: "none",
//               fontSize: 13,
//             }}
//           />
//         </div>
//       </div>

//       <section className="t-card t-submission-list">
//         {loading && shown.length === 0 && (
//           <p className="t-empty-copy" style={{ padding: 18 }}>
//             Loading submissions…
//           </p>
//         )}

//         {!loading && shown.length === 0 && (
//           <p className="t-empty-copy" style={{ padding: 18 }}>
//             {filter === "All"
//               ? search
//                 ? `No submissions match "${search}".`
//                 : "No final submissions yet."
//               : `No submissions in "${filter}".`}
//           </p>
//         )}

//         {shown.map((item) => {
//           const groupName = groupNameOf(item);
//           const groupCode = groupCodeOf(item);
//           const leaderName = leaderNameOf(item);
//           const projectTitle = projectTitleOf(item);
//           const itemCount = itemCountOf(item);
//           const hasMarks = item.marks !== null && item.marks !== undefined;
//           const isGraded = item.status === "graded";
//           const isRedo = item.status === "redo-requested";
//           const statusLabel = STATUS_LABEL[item.status] ?? item.status;

//           return (
//             <article key={item._id}>
//               <span className="t-file-mark">
//                 <Icon name="file" />
//               </span>

//               <div>
//                 <div>
//                   <Badge tone={STATUS_TONE[item.status] ?? "slate"}>
//                     {statusLabel}
//                   </Badge>
//                   <small>{formatStamp(item.submittedAt)}</small>
//                   {item.resubmittedAt && (
//                     <small style={{ marginLeft: 8, color: "#94600e" }}>
//                       Resubmitted
//                     </small>
//                   )}
//                 </div>

//                 <h2>{groupName}</h2>
//                 <p>
//                   {item.title ?? "Final submission"}
//                   {projectTitle ? ` · ${projectTitle}` : ""}
//                 </p>

//                 <footer>
//                   <span>
//                     <Icon name="users" size={14} /> Led by {leaderName}
//                   </span>
//                   <span>
//                     <Icon name="file" size={14} /> {itemCount} compiled item
//                     {itemCount === 1 ? "" : "s"}
//                   </span>
//                   {hasMarks && (
//                     <span>
//                       <Icon name="check" size={14} /> Score: {item.marks}/100
//                       {item.grade ? ` (${item.grade})` : ""}
//                     </span>
//                   )}
//                   {groupCode && (
//                     <span>
//                       <Icon name="folder" size={14} /> {groupCode}
//                     </span>
//                   )}
//                 </footer>

//                 {isRedo && item.redoFeedback && (
//                   <div
//                     style={{
//                       marginTop: 8,
//                       padding: 8,
//                       background: "#fff9e6",
//                       border: "1px solid #f0e2b6",
//                       borderRadius: 6,
//                       fontSize: 12,
//                       color: "#5f5024",
//                     }}
//                   >
//                     <b>Redo feedback:</b> {item.redoFeedback}
//                   </div>
//                 )}
//               </div>

//               <Button
//                 kind={isGraded ? "secondary" : "primary"}
//                 onClick={() => handleOpen(item)}
//               >
//                 {isGraded
//                   ? "Review assessment"
//                   : isRedo
//                     ? "View redo request"
//                     : "Grade submission"}{" "}
//                 <Icon name="arrow" size={15} />
//               </Button>
//             </article>
//           );
//         })}
//       </section>
//     </>
//   );
// }
