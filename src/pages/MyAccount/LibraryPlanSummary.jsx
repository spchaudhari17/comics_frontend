import React, { useEffect, useState } from "react";
import { Button, Spinner } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import API from "../../API";
import { canUseLibrary, formatDate } from "../Library/libraryShared";
import { LIBRARY_PRICE_LABEL, startLibraryCheckout } from "../Library/LibraryPlanPanel";

// My Subscription tab: Library plan ka chhota card (sirf jaankari).
// Cancel / keep-bundle jaise kaam My Library me hi hote hain.
// `data` (My Subscription pehle se laata hai) mile to dobara API call nahi
const LibraryPlanSummary = ({ data: initialData = null }) => {
    const navigate = useNavigate();
    const [data, setData] = useState(initialData);
    const [loading, setLoading] = useState(!initialData);
    const [busy, setBusy] = useState(false);
    const allowed = canUseLibrary();

    useEffect(() => {
        if (!allowed || initialData) return;
        API.get("/library/me")
            .then((res) => setData(res.data.data))
            .catch(() => setData(null))
            .finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [allowed]);

    if (!allowed) return null;

    if (loading) {
        return (
            <div className="card border-0 shadow-sm">
                <div className="card-body py-4 text-center text-muted small">
                    <Spinner size="sm" className="me-2" />Loading library plan...
                </div>
            </div>
        );
    }
    if (!data || !data.enabled) return null;

    const { usage, students } = data;
    const paid = usage.plan === "paid";
    const sub = usage.subscription || {};

    const status = !paid
        ? { label: "Free", cls: "bg-success" }
        : sub.cancelAtPeriodEnd
            ? { label: "Ending", cls: "bg-warning text-dark" }
            : sub.paymentIssue
                ? { label: "Payment issue", cls: "bg-danger" }
                : { label: "Active", cls: "bg-success" };

    const line = !paid
        ? "Free forever · no card needed"
        : sub.cancelAtPeriodEnd
            ? `Ends on ${formatDate(sub.currentPeriodEnd)}, then moves to the free plan`
            : `Renews on ${formatDate(sub.currentPeriodEnd)}`;

    const stats = [
        ["Bundles in use", `${usage.activeBundles} / ${usage.maxActiveBundles}`],
        ["Swaps", usage.replacementsUnlimited ? "Unlimited" : `${usage.remainingReplacements} of ${usage.monthlyReplacements} left`],
        ["Students", `${students.count}${students.limit ? ` / ${students.limit}` : ""}`],
    ];

    return (
        <div className="card border-0 shadow-sm overflow-hidden">
            <div
                className="card-body p-4 text-white"
                style={{ background: paid ? "linear-gradient(120deg, #6A11CB 0%, #2575FC 100%)" : "linear-gradient(120deg, #0F766E 0%, #16A34A 100%)" }}
            >
                <div className="d-flex justify-content-between align-items-start flex-wrap gap-3">
                    <div>
                        <small className="text-uppercase fw-semibold" style={{ letterSpacing: "1px", fontSize: "0.7rem", opacity: 0.85 }}>
                            Library plan
                        </small>
                        <h3 className="fw-bold mb-1 mt-1">
                            <i className={`bi ${paid ? "bi-gem" : "bi-book"} me-2`}></i>
                            {paid ? `Paid Library · ${LIBRARY_PRICE_LABEL}` : "Free Library"}
                        </h3>
                        <div className="small" style={{ opacity: 0.9 }}>{line}</div>
                    </div>
                    <span className={`badge ${status.cls} px-3 py-2`} style={{ fontSize: "0.8rem" }}>{status.label}</span>
                </div>
            </div>

            <div className="card-body p-3 p-md-4">
                <div className="row g-3 mb-3">
                    {stats.map(([label, value]) => (
                        <div className="col-4" key={label}>
                            <small className="text-muted fw-semibold text-uppercase d-block" style={{ fontSize: "0.68rem", letterSpacing: "0.5px" }}>
                                {label}
                            </small>
                            <div className="fw-bold" style={{ color: "#1a1a2e" }}>{value}</div>
                        </div>
                    ))}
                </div>

                <div className="d-flex flex-wrap gap-2">
                    <Button variant={paid ? "primary" : "outline-primary"} onClick={() => navigate("/my-library")}>
                        <i className="bi bi-collection me-1"></i>{paid ? "Manage library plan" : "Open My Library"}
                    </Button>
                    {!paid && data.upgradeAvailable && (
                        <Button
                            disabled={busy}
                            onClick={async () => {
                                setBusy(true);
                                if (!(await startLibraryCheckout("my_subscription"))) setBusy(false);
                            }}
                        >
                            {busy ? <Spinner size="sm" /> : (<><i className="bi bi-lightning-charge me-1"></i>Upgrade · {LIBRARY_PRICE_LABEL}</>)}
                        </Button>
                    )}
                </div>
                {paid && (
                    <small className="text-muted d-block mt-2">Cancel, resume or update your card from My Library.</small>
                )}
            </div>
        </div>
    );
};

export default LibraryPlanSummary;
