import React, { useEffect, useState } from "react";
import { Alert, Button, Modal, Spinner } from "react-bootstrap";
import { toast } from "react-toastify";
import API from "../../API";
import { Loader } from "../../lib/loader";

// Library sirf teachers (web "user") + admin use karte hain (backend bhi yahi check karta hai)
export const LIBRARY_ROLES = ["user", "teacher", "admin"];

export const getStoredUser = () => {
    try {
        return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
        return null;
    }
};

export const canUseLibrary = (user = getStoredUser()) => !!user && LIBRARY_ROLES.includes(user.userType);

export const formatDate = (value) =>
    value
        ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
        : "-";

export const PLACEHOLDER_THUMB = "https://via.placeholder.com/300x200?text=Kridemy";

// Backend error -> toast. Code return karta hai taaki page apna flow chala sake.
export const showLibraryError = (err, fallback = "Something went wrong") => {
    const data = err?.response?.data || {};
    if (data.code !== "ACTIVE_LIMIT_REACHED") {
        toast.error(data.message || fallback);
    }
    return { code: data.code, data };
};

// ---------------------------------------------------------------------
// Teacher guide: free library kaise kaam karta hai (limits backend se)
// ---------------------------------------------------------------------
export const HowLibraryWorks = ({ usage, defaultOpen = false }) => {
    const [open, setOpen] = useState(defaultOpen);

    const bundles = usage?.maxActiveBundles ?? 1;
    const swaps = usage?.replacementsUnlimited ? "unlimited" : (usage?.monthlyReplacements ?? 5);
    const students = usage?.studentLimit ?? 20;

    const steps = [
        ["bi-search", "Pick a bundle", "Browse the library and click Borrow. It's free, no card needed."],
        ["bi-people", "Your students get it", "Students you added see the comics, quizzes, FAQs and Did You Know in the student app."],
        ["bi-arrow-left-right", "Swap when you're done", `Keep ${bundles} bundle${bundles === 1 ? "" : "s"} at a time. Return one to borrow another. Your first borrow is free, then you get ${swaps} swap${swaps === 1 ? "" : "s"} a month.`],
        ["bi-shield-check", "Nothing is lost", "Returning a bundle keeps all student scores and progress. Bundles you bought or made are never affected."],
    ];

    return (
        <div className="border rounded-4 bg-white mb-3">
            <button
                type="button"
                className="btn w-100 d-flex justify-content-between align-items-center px-3 py-2 text-start"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
            >
                <span className="fw-semibold">
                    <i className="bi bi-lightbulb me-2 text-warning"></i>How the free library works
                </span>
                <i className={`bi ${open ? "bi-chevron-up" : "bi-chevron-down"}`}></i>
            </button>
            {open && (
                <div className="px-3 pb-3">
                    <div className="row g-2">
                        {steps.map(([icon, title, text], i) => (
                            <div className="col-md-6 col-xl-3" key={title}>
                                <div className="h-100 rounded-3 p-3 bg-light d-flex gap-2 small">
                                    <i className={`bi ${icon} fs-5 text-primary`}></i>
                                    <div>
                                        <div className="fw-semibold">{i + 1}. {title}</div>
                                        <div className="text-muted">{text}</div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="small text-muted mt-2">
                        {usage?.plan === "paid" ? "Paid plan" : "Free plan"}: {bundles} bundle{bundles === 1 ? "" : "s"} at a time · {swaps} swap{swaps === 1 ? "" : "s"} a month · up to {students} students · no PDF downloads for borrowed bundles.
                    </div>
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------------
// Return warning modal (preview -> confirm)
// ---------------------------------------------------------------------
export const ReturnBundleModal = ({ show, bundle, onClose, onReturned }) => {
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!show || !bundle?._id) return;
        let cancelled = false;
        setPreview(null);
        setLoading(true);
        API.get(`/library/return-preview/${bundle._id}`)
            .then((res) => !cancelled && setPreview(res.data.data))
            .catch((err) => {
                if (cancelled) return;
                showLibraryError(err, "Failed to check this bundle");
                onClose();
            })
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [show, bundle?._id]);

    const handleReturn = async () => {
        try {
            setSubmitting(true);
            const res = await API.post("/library/return", { bundleId: bundle._id, confirm: true });
            toast.success(res.data.message || "Bundle returned");
            onReturned?.(res.data.data);
            onClose();
        } catch (err) {
            showLibraryError(err, "Failed to return bundle");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal show={show} onHide={submitting ? undefined : onClose} centered>
            <Modal.Header closeButton={!submitting}>
                <Modal.Title className="fs-5">Return "{bundle?.title}"?</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {loading || !preview ? (
<div className="position-relative" style={{ minHeight: 160 }}><Loader /></div>
                ) : (
                    <>
                        {preview.warnings.length > 0 && (
                            <Alert variant="warning">
                                <div className="fw-semibold mb-1">
                                    <i className="bi bi-exclamation-triangle me-1"></i>Before you return
                                </div>
                                <ul className="mb-0 ps-3">
                                    {preview.warnings.map((w) => (
                                        <li key={w}>{w}</li>
                                    ))}
                                </ul>
                            </Alert>
                        )}
                        <ul className="small text-muted mb-0 ps-3">
                            <li>Your students lose access to this bundle (unless they have it some other way).</li>
                            <li>Quiz results, XP, coins and progress are kept.</li>
                            <li>Your own, created and purchased comics are not affected.</li>
                            {!preview.usage.replacementsUnlimited && (
                                <li>
                                    Borrowing another bundle uses 1 swap
                                    {` (${preview.usage.remainingReplacements} left this month).`}
                                </li>
                            )}
                        </ul>
                    </>
                )}
            </Modal.Body>
            <Modal.Footer>
                <Button variant="outline-secondary" onClick={onClose} disabled={submitting}>
                    Keep it
                </Button>
                <Button variant="danger" onClick={handleReturn} disabled={submitting || loading || !preview}>
                    {submitting ? <Spinner size="sm" /> : "Return bundle"}
                </Button>
            </Modal.Footer>
        </Modal>
    );
};

// ---------------------------------------------------------------------
// Replace picker: limit poori ho to "kaunsa bundle wapas karein?"
// newBundle = jo borrow karna hai
// ---------------------------------------------------------------------
export const ReplaceBundleModal = ({ show, newBundle, onClose, onReplaced }) => {
    const [library, setLibrary] = useState(null);
    const [selected, setSelected] = useState(null);
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!show) return;
        setSelected(null);
        setPreview(null);
        setLoading(true);
        API.get("/library/me")
            .then((res) => {
                const data = res.data.data;
                setLibrary(data);
                if (data.borrowed.length === 1) setSelected(data.borrowed[0].bundleId);
            })
            .catch((err) => {
                showLibraryError(err, "Failed to load My Library");
                onClose();
            })
            .finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [show]);

    // Chune hue bundle ki warning
    useEffect(() => {
        if (!show || !selected) return;
        let cancelled = false;
        setPreview(null);
        API.get(`/library/return-preview/${selected}`)
            .then((res) => !cancelled && setPreview(res.data.data))
            .catch(() => !cancelled && setPreview(null));
        return () => {
            cancelled = true;
        };
    }, [show, selected]);

    const usage = library?.usage;
    const noReplacementsLeft =
        usage && !usage.firstBorrowFree && !usage.replacementsUnlimited && usage.remainingReplacements <= 0;

    const handleReplace = async () => {
        try {
            setSubmitting(true);
            const res = await API.post("/library/replace", {
                returnBundleId: selected,
                borrowBundleId: newBundle._id,
                confirm: true,
            });
            toast.success(res.data.message || "Bundle replaced");
            onReplaced?.(res.data.data);
            onClose();
        } catch (err) {
            showLibraryError(err, "Failed to replace bundle");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal show={show} onHide={submitting ? undefined : onClose} centered size="lg">
            <Modal.Header closeButton={!submitting}>
                <Modal.Title className="fs-5">Your library is full</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {loading || !library ? (
<div className="position-relative" style={{ minHeight: 160 }}><Loader /></div>
                ) : (
                    <>
                        <p className="mb-3">
                            You can have <strong>{usage.maxActiveBundles}</strong> active library bundle
                            {usage.maxActiveBundles === 1 ? "" : "s"}. To add <strong>"{newBundle?.title}"</strong>,
                            choose a bundle to return:
                        </p>

                        {noReplacementsLeft && (
                            <Alert variant="danger">
                                You have used all {usage.monthlyReplacements} swaps this month. You can swap again from{" "}
                                {formatDate(usage.replacementsResetAt)}.
                                {library.upgradeAvailable && (
                                    <div className="mt-2">
                                        <Button
                                            size="sm"
                                            variant="danger"
                                            onClick={async () => {
                                                const { startLibraryCheckout } = await import("./LibraryPlanPanel");
                                                startLibraryCheckout("replace_modal");
                                            }}
                                        >
                                            Upgrade for unlimited swaps ($4.99/month)
                                        </Button>
                                    </div>
                                )}
                            </Alert>
                        )}

                        <div className="list-group mb-3">
                            {library.borrowed.map((b) => (
                                <label
                                    key={b.bundleId}
                                    className={`list-group-item d-flex align-items-center gap-3 ${selected === b.bundleId ? "active" : ""}`}
                                    style={{ cursor: noReplacementsLeft ? "not-allowed" : "pointer" }}
                                >
                                    <input
                                        type="radio"
                                        className="form-check-input m-0"
                                        name="returnBundle"
                                        disabled={noReplacementsLeft}
                                        checked={selected === b.bundleId}
                                        onChange={() => setSelected(b.bundleId)}
                                    />
                                    <img
                                        src={b.bundle?.thumbnail || PLACEHOLDER_THUMB}
                                        alt=""
                                        style={{ width: 56, height: 40, objectFit: "cover" }}
                                        className="rounded"
                                    />
                                    <div className="flex-grow-1 min-w-0">
                                        <div className="fw-semibold text-truncate">{b.bundle?.title || "Bundle"}</div>
                                        <div className="small opacity-75">
                                            Borrowed {formatDate(b.borrowedAt)} · {b.studentActivity} active student
                                            {b.studentActivity === 1 ? "" : "s"}
                                        </div>
                                    </div>
                                </label>
                            ))}
                        </div>

                        {/* Swaps khatam wali baat upar laal box me pehle se hai, dobara nahi */}
                        {!noReplacementsLeft && preview?.warnings?.length > 0 && (
                            <Alert variant="warning" className="small">
                                <ul className="mb-0 ps-3">
                                    {preview.warnings.map((w) => (
                                        <li key={w}>{w}</li>
                                    ))}
                                </ul>
                            </Alert>
                        )}

                        {!noReplacementsLeft && !usage.replacementsUnlimited && (
                            <div className="small text-muted">
                                This uses 1 swap ({usage.remainingReplacements} left this month). Student progress
                                on the returned bundle is kept.
                            </div>
                        )}
                    </>
                )}
            </Modal.Body>
            <Modal.Footer>
                <Button variant="outline-secondary" onClick={onClose} disabled={submitting}>
                    Cancel
                </Button>
                <Button
                    variant="primary"
                    onClick={handleReplace}
                    disabled={submitting || !selected || noReplacementsLeft || loading}
                >
                    {submitting ? <Spinner size="sm" /> : "Return & borrow"}
                </Button>
            </Modal.Footer>
        </Modal>
    );
};
