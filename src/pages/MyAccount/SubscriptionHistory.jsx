// import React, { useEffect, useState } from "react";
// import API from "../../API";

// const SubscriptionHistory = () => {
//   const [history, setHistory] = useState([]);
//   const [loading, setLoading] = useState(true);

//   useEffect(() => {
//     API.get("/subscription/history")
//       .then(res => setHistory(res.data.history || []))
//       .finally(() => setLoading(false));
//   }, []);

//   if (loading) return <p>Loading history...</p>;

//   if (!history.length) {
//     return <p className="text-muted">No subscription history found.</p>;
//   }

//   return (
//     <div>
//       <h5 className="fw-bold mb-3">Subscription History</h5>

//       <table className="table table-dark table-borderless">
//         <thead>
//           <tr>
//             <th>#</th>
//             <th>Plan</th>
//             <th>Date</th>
//             <th>Status</th>
//             <th>Amount</th>
//           </tr>
//         </thead>

//         <tbody>
//           {history.map((item, i) => (
//             <tr key={item._id}>
//               <td>{i + 1}</td>
//               <td className="text-capitalize">{item.planType}</td>
//               <td>
//                 {new Date(item.createdAt).toLocaleString()}
//               </td>
//               <td>
//                 <span
//                   className={`badge ${item.status === "cancelled"
//                       ? "bg-danger"
//                       : item.status === "renewed"
//                         ? "bg-success"
//                         : "bg-primary"
//                     }`}
//                 >
//                   {item.status}
//                 </span>
//               </td>
//               <td>
//                 {item.amount ? `$${item.amount}` : "-"}
//               </td>
//             </tr>
//           ))}
//         </tbody>
//       </table>
//     </div>
//   );
// };

// export default SubscriptionHistory;


import React, { useEffect, useState } from "react";
import { Spinner, Badge, Form, InputGroup } from "react-bootstrap";
import API from "../../API";
import { canUseLibrary } from "../Library/libraryShared";

// Saare statuses ke saaf labels (creation plan + library)
const STATUS_META = {
  // Comic creation / dashboard plan
  created: { bg: "primary", label: "Started", icon: "●" },
  trial_started: { bg: "info", label: "Trial started", icon: "◐", textDark: true },
  renewed: { bg: "success", label: "Renewed", icon: "↻" },
  cancel_requested: { bg: "warning", label: "Cancellation requested", icon: "◔", textDark: true },
  cancelled: { bg: "danger", label: "Cancelled", icon: "✕" },
  expired: { bg: "secondary", label: "Expired", icon: "○" },
  payment_failed: { bg: "danger", label: "Payment failed", icon: "!" },
  replaced_by_new_plan: { bg: "secondary", label: "Changed plan", icon: "⇄" },
  active: { bg: "primary", label: "Active", icon: "●" },
  trialing: { bg: "info", label: "Trial", icon: "◐", textDark: true },
  to_cancel: { bg: "warning", label: "Cancelling", icon: "◔", textDark: true },
  // Library plan
  upgraded: { bg: "primary", label: "Upgraded", icon: "★" },
  first_payment: { bg: "success", label: "Paid", icon: "✓" },
  renewal_payment: { bg: "success", label: "Renewed", icon: "↻" },
  payment_due: { bg: "warning", label: "Payment pending", icon: "◔", textDark: true },
  cancel_scheduled: { bg: "warning", label: "Cancellation scheduled", icon: "◔", textDark: true },
  resumed: { bg: "info", label: "Cancellation undone", icon: "↺", textDark: true },
  moved_to_free: { bg: "secondary", label: "Moved to free plan", icon: "↓" },
};

const getStatusMeta = (status) =>
  STATUS_META[status] || {
    bg: "secondary",
    label: String(status || "-").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()),
    icon: "•",
  };

const PLAN_LABELS = { bundle: "Bundle", dashboard: "Dashboard", library: "Library" };

const formatDate = (dateStr) =>
  new Date(dateStr).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const formatAmount = (amount) => (amount ? `$${Number(amount).toFixed(2)}` : "—");

const PlanChip = ({ item }) => (
  <span className={`plan-chip ${item.source === "library" ? "is-library" : ""}`}>
    <i className={`bi ${item.source === "library" ? "bi-book" : "bi-brush"}`}></i>
    {PLAN_LABELS[item.planType] || item.planType || "Unknown"}
  </span>
);

const StatusBadge = ({ status }) => {
  const meta = getStatusMeta(status);
  return (
    <Badge
      bg={meta.bg}
      className={meta.textDark ? "text-dark" : ""}
      pill
      style={{ fontWeight: 600, padding: "0.45em 0.85em" }}
    >
      <span className="me-1">{meta.icon}</span>
      {meta.label}
    </Badge>
  );
};

const AmountCell = ({ item }) => (
  <>
    <span className="fw-semibold">{formatAmount(item.amount)}</span>
    {item.receiptUrl && (
      <a href={item.receiptUrl} target="_blank" rel="noreferrer" className="small ms-2 text-decoration-none">
        Receipt <i className="bi bi-box-arrow-up-right"></i>
      </a>
    )}
  </>
);

const SubscriptionHistory = () => {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [libraryPaymentsMissing, setLibraryPaymentsMissing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");

  useEffect(() => {
    // Dono alag APIs, ek list me (purana /subscription/history waisa hi)
    const creation = API.get("/subscription/history")
      .then((res) => (res.data.history || []).map((h) => ({ ...h, source: "creation" })))
      .catch(() => []);

    const library = canUseLibrary()
      ? API.get("/library/subscription/history")
        .then((res) => {
          const d = res.data.data || {};
          if (d.paymentsAvailable === false) setLibraryPaymentsMissing(true);
          return (d.items || []).map((i) => ({
            _id: `lib-${i._id}`,
            source: "library",
            planType: "library",
            status: i.type,
            createdAt: i.date,
            amount: i.kind === "payment" && i.paid ? i.amount : null,
            detail: i.detail,
            receiptUrl: i.receiptUrl,
          }));
        })
        .catch(() => [])
      : Promise.resolve([]);

    Promise.all([creation, library])
      .then(([a, b]) => setHistory([...a, ...b].sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt))))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center py-5">
        <Spinner animation="border" variant="primary" />
        <span className="ms-3 text-muted">Loading history...</span>
      </div>
    );
  }

  if (!history.length) {
    return (
      <div className="card border-0 shadow-sm">
        <div className="card-body text-center py-5">
          <div
            className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle bg-light"
            style={{ width: 64, height: 64 }}
          >
            <span style={{ fontSize: 28 }}>🧾</span>
          </div>
          <h5 className="fw-bold mb-2">No Subscription History</h5>
          <p className="text-muted mb-0">
            You don't have any past subscription activity yet. Your comic creation and library plan activity will show here.
          </p>
        </div>
      </div>
    );
  }

  // ---- Filtering ----
  const term = search.toLowerCase();
  const filtered = history.filter((item) => {
    const text = `${PLAN_LABELS[item.planType] || item.planType || ""} ${getStatusMeta(item.status).label} ${item.detail || ""}`.toLowerCase();
    const matchesSearch = !term || text.includes(term);
    const matchesStatus = statusFilter === "all" || item.status === statusFilter;
    const matchesPlan = planFilter === "all" || item.source === planFilter;
    return matchesSearch && matchesStatus && matchesPlan;
  });

  const totalSpent = history.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const creationSpent = history.filter((h) => h.source === "creation").reduce((s, h) => s + (Number(h.amount) || 0), 0);
  const librarySpent = totalSpent - creationSpent;
  const hasLibrary = history.some((h) => h.source === "library");

  const uniqueStatuses = [
    "all",
    ...new Set(history.filter((h) => planFilter === "all" || h.source === planFilter).map((h) => h.status)),
  ];

  const summary = [
    ["Total Records", history.length, ""],
    ["Total Spent", `$${totalSpent.toFixed(2)}`, "text-success"],
  ];
  if (hasLibrary) {
    summary.push(["Comic Creation", `$${creationSpent.toFixed(2)}`, ""]);
    summary.push(["Library", `$${librarySpent.toFixed(2)}`, ""]);
  }

  return (
    <div>
      <style>{`
        .history-row { transition: background-color 0.15s ease; }
        .history-row:hover { background-color: rgba(13, 110, 253, 0.05); }
        .history-table thead th {
          font-size: 0.72rem;
          text-transform: uppercase;
          letter-spacing: 0.6px;
          color: #6c757d;
          font-weight: 600;
          border-bottom: 2px solid #e9ecef;
          padding: 0.75rem 1rem;
          background: transparent;
        }
        .history-table tbody td {
          padding: 1rem;
          vertical-align: middle;
          border-bottom: 1px solid #f1f3f5;
        }
        .history-table tbody tr:last-child td { border-bottom: none; }
        .summary-card {
          background: linear-gradient(135deg, #f8f9ff 0%, #eef2ff 100%);
          border: 1px solid #e5e9f5;
        }
        .plan-chip {
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          padding: 0.35rem 0.75rem;
          border-radius: 999px;
          background: #eef2ff;
          color: #4338ca;
          font-weight: 600;
          font-size: 0.85rem;
        }
        .plan-chip.is-library { background: #f3e8ff; color: #6A11CB; }
      `}</style>

      {/* ===== HEADER ===== */}
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div>
          <h5 className="fw-bold mb-0">Subscription History</h5>
          <small className="text-muted">
            {history.length} record{history.length !== 1 ? "s" : ""} · comic creation and library plans
          </small>
        </div>
      </div>

      {/* ===== SUMMARY CARDS ===== */}
      <div className="row g-3 mb-4">
        {summary.map(([label, value, cls]) => (
          <div className="col-6 col-md-3" key={label}>
            <div className="card border-0 shadow-sm summary-card h-100">
              <div className="card-body p-3">
                <small
                  className="text-muted fw-semibold text-uppercase d-block mb-1"
                  style={{ fontSize: "0.7rem", letterSpacing: "0.5px" }}
                >
                  {label}
                </small>
                <div className={`fw-bold ${cls}`} style={{ fontSize: "1.4rem" }}>
                  {value}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {libraryPaymentsMissing && (
        <div className="alert alert-light border small mb-3">
          <i className="bi bi-info-circle me-1"></i>
          Library payments couldn't be loaded right now. Plan changes are still shown.
        </div>
      )}

      {/* ===== FILTERS ===== */}
      <div className="row g-2 mb-3">
        <div className="col-md-5">
          <InputGroup size="sm">
            <InputGroup.Text className="bg-white border-end-0">🔍</InputGroup.Text>
            <Form.Control
              placeholder="Search plan or status..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="border-start-0"
            />
          </InputGroup>
        </div>
        <div className="col-6 col-md-3">
          <Form.Select
            size="sm"
            value={planFilter}
            onChange={(e) => {
              setPlanFilter(e.target.value);
              setStatusFilter("all");
            }}
          >
            <option value="all">All plans</option>
            <option value="creation">Comic creation</option>
            <option value="library">Library</option>
          </Form.Select>
        </div>
        <div className="col-6 col-md-3">
          <Form.Select size="sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            {uniqueStatuses.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? "All statuses" : getStatusMeta(s).label}
              </option>
            ))}
          </Form.Select>
        </div>
      </div>

      {/* ===== TABLE (desktop) ===== */}
      <div className="card border-0 shadow-sm d-none d-md-block">
        <div className="table-responsive">
          <table className="table history-table mb-0 align-middle">
            <thead>
              <tr>
                <th style={{ width: 60 }}>#</th>
                <th>Plan</th>
                <th>Date</th>
                <th>Status</th>
                <th className="text-end">Amount</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center text-muted py-4">
                    No matching records.
                  </td>
                </tr>
              ) : (
                filtered.map((item, i) => (
                  <tr key={item._id} className="history-row">
                    <td className="text-muted fw-semibold">{String(i + 1).padStart(2, "0")}</td>
                    <td>
                      <PlanChip item={item} />
                    </td>
                    <td className="text-muted small">{formatDate(item.createdAt)}</td>
                    <td>
                      <StatusBadge status={item.status} />
                      {item.detail && <div className="small text-muted mt-1">{item.detail}</div>}
                    </td>
                    <td className="text-end">
                      <AmountCell item={item} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ===== CARDS (mobile) ===== */}
      <div className="d-md-none">
        {filtered.length === 0 ? (
          <p className="text-muted text-center py-4">No matching records.</p>
        ) : (
          filtered.map((item) => (
            <div key={item._id} className="card border-0 shadow-sm mb-3">
              <div className="card-body p-3">
                <div className="d-flex justify-content-between align-items-start mb-2">
                  <PlanChip item={item} />
                  <StatusBadge status={item.status} />
                </div>
                {item.detail && <div className="small text-muted mb-1">{item.detail}</div>}
                <div className="d-flex justify-content-between small text-muted mb-1">
                  <span>📅 {formatDate(item.createdAt)}</span>
                </div>
                <div className="d-flex justify-content-between align-items-center mt-2 pt-2 border-top">
                  <span className="text-muted small">Amount</span>
                  <span>
                    <AmountCell item={item} />
                  </span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default SubscriptionHistory;
