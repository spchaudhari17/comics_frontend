import React, { useState } from "react";
import { Alert, Badge, Button, Form, Modal, Spinner } from "react-bootstrap";
import { toast } from "react-toastify";
import API from "../../API";
import { trackClick } from "../../utility/analytics";
import { formatDate } from "./libraryShared";

export const LIBRARY_PRICE_LABEL = "$4.99 / month";

// Stripe checkout pe bhejo (free -> paid)
export const startLibraryCheckout = async (location = "my_library") => {
    trackClick("library_upgrade_click", { location });
    try {
        const res = await API.post("/library/subscribe");
        window.location.href = res.data.data.url;
        return true;
    } catch (err) {
        toast.error(err.response?.data?.message || "Could not start checkout");
        return false;
    }
};

const goToCardUpdate = async () => {
    try {
        const res = await API.post("/library/subscription/update-card");
        window.location.href = res.data.data.url;
    } catch (err) {
        toast.error(err.response?.data?.message || "Could not open the card page");
    }
};

// ---------------------------------------------------------------------
// Free teacher: upgrade card
// ---------------------------------------------------------------------
const UpgradeCard = ({ paidPlan }) => {
    const [busy, setBusy] = useState(false);
    const perks = [
        ["bi-collection", `${paidPlan?.activeBundles ?? 5} bundles at a time`],
        ["bi-arrow-left-right", paidPlan?.monthlyReplacements === -1 ? "Unlimited swaps" : `${paidPlan?.monthlyReplacements} swaps a month`],
        ["bi-people", `Up to ${paidPlan?.studentLimit ?? 100} students`],
        ["bi-x-circle", "Cancel anytime"],
    ];

    return (
        <div className="lib-section lib-tone-purple mb-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                <div>
                    <div className="lib-section-head">
                        <span className="lib-icon"><i className="bi bi-gem"></i></span>
                        <span className="lib-section-title">Get more with the Paid Library plan</span>
                        <Badge bg="primary" pill className="px-3">{LIBRARY_PRICE_LABEL}</Badge>
                    </div>
                    <div className="lib-chip-row mt-2">
                        {perks.map(([icon, text]) => (
                            <span key={text} className="lib-chip"><i className={`bi ${icon}`}></i>{text}</span>
                        ))}
                    </div>
                    <div className="small text-muted mt-2">
                        Your current bundles stay. Borrowed bundles still don't include PDF downloads.
                    </div>
                </div>
                <Button
                    size="lg"
                    disabled={busy}
                    onClick={async () => {
                        setBusy(true);
                        if (!(await startLibraryCheckout("my_library_card"))) setBusy(false);
                    }}
                >
                    {busy ? <Spinner size="sm" /> : (<><i className="bi bi-lightning-charge me-1"></i>Upgrade</>)}
                </Button>
            </div>
        </div>
    );
};

// ---------------------------------------------------------------------
// Cancel modal: free plan pe kaunsa bundle rahega
// ---------------------------------------------------------------------
const CancelPlanModal = ({ show, onClose, borrowed, usage, freeBundles, onDone }) => {
    const [keep, setKeep] = useState("");
    const [busy, setBusy] = useState(false);
    const endDate = formatDate(usage.subscription?.currentPeriodEnd);
    const needChoice = borrowed.length > freeBundles;

    const submit = async () => {
        try {
            setBusy(true);
            const res = await API.post("/library/subscription/cancel", { keepBundleId: keep || undefined });
            toast.success(res.data.message || "Cancelled");
            onDone();
            onClose();
        } catch (err) {
            toast.error(err.response?.data?.message || "Could not cancel");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal show={show} onHide={busy ? undefined : onClose} centered>
            <Modal.Header closeButton={!busy}>
                <Modal.Title className="fs-5">Cancel the paid library plan?</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <ul className="small ps-3 mb-3">
                    <li>You keep every paid feature until <strong>{endDate}</strong>. No more charges after that.</li>
                    <li>Then you move to the free plan: {freeBundles} bundle at a time and its student limit.</li>
                    <li>Students and their progress are never deleted. Your own and purchased bundles are not affected.</li>
                </ul>

                {needChoice && (
                    <Form.Group>
                        <Form.Label className="fw-semibold small">Which bundle should stay on the free plan?</Form.Label>
                        <Form.Select value={keep} onChange={(e) => setKeep(e.target.value)}>
                            <option value="">Decide automatically (the one your students use most)</option>
                            {borrowed.map((b) => (
                                <option key={b.bundleId} value={b.bundleId}>{b.bundle?.title || "Bundle"}</option>
                            ))}
                        </Form.Select>
                        <div className="small text-muted mt-1">The others are returned on {endDate}. You can change this until then.</div>
                    </Form.Group>
                )}
            </Modal.Body>
            <Modal.Footer>
                <Button variant="outline-secondary" onClick={onClose} disabled={busy}>Keep my plan</Button>
                <Button variant="danger" onClick={submit} disabled={busy}>
                    {busy ? <Spinner size="sm" /> : "Cancel at period end"}
                </Button>
            </Modal.Footer>
        </Modal>
    );
};

// ---------------------------------------------------------------------
// Paid teacher: plan card (renew / ending / payment issue)
// ---------------------------------------------------------------------
const PaidPlanCard = ({ usage, borrowed, freeBundles, onChanged }) => {
    const sub = usage.subscription || {};
    const [showCancel, setShowCancel] = useState(false);
    const [busy, setBusy] = useState(false);

    const resume = async () => {
        try {
            setBusy(true);
            const res = await API.post("/library/subscription/resume");
            toast.success(res.data.message || "Resumed");
            onChanged();
        } catch (err) {
            toast.error(err.response?.data?.message || "Could not resume");
        } finally {
            setBusy(false);
        }
    };

    const changeKeep = async (bundleId) => {
        if (!bundleId) return;
        try {
            const res = await API.post("/library/subscription/keep-bundle", { bundleId });
            toast.success(res.data.message || "Saved");
            onChanged();
        } catch (err) {
            toast.error(err.response?.data?.message || "Could not save");
        }
    };

    return (
        <div className={`lib-section mb-3 ${sub.cancelAtPeriodEnd || sub.paymentIssue ? "lib-tone-orange" : "lib-tone-green"}`}>
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                <div>
                    <div className="lib-section-head">
                        <span className="lib-icon"><i className="bi bi-gem"></i></span>
                        <span className="lib-section-title">Paid Library plan</span>
                        <Badge bg={sub.cancelAtPeriodEnd ? "warning" : sub.paymentIssue ? "danger" : "success"} text={sub.cancelAtPeriodEnd ? "dark" : undefined} pill className="px-3">
                            {sub.cancelAtPeriodEnd ? "Ending" : sub.paymentIssue ? "Payment issue" : "Active"}
                        </Badge>
                    </div>
                    <div className="small text-muted">
                        {LIBRARY_PRICE_LABEL} ·{" "}
                        {sub.cancelAtPeriodEnd
                            ? `Ends on ${formatDate(sub.currentPeriodEnd)}, then you move to the free plan`
                            : `Renews on ${formatDate(sub.currentPeriodEnd)}`}
                    </div>
                </div>
                <div className="d-flex flex-wrap gap-2">
                    <Button size="sm" variant="outline-secondary" onClick={goToCardUpdate}>
                        <i className="bi bi-credit-card me-1"></i>Update card
                    </Button>
                    {sub.cancelAtPeriodEnd ? (
                        <Button size="sm" onClick={resume} disabled={busy}>
                            {busy ? <Spinner size="sm" /> : "Keep paid plan"}
                        </Button>
                    ) : (
                        <Button size="sm" variant="outline-danger" onClick={() => setShowCancel(true)}>Cancel plan</Button>
                    )}
                </div>
            </div>

            {sub.paymentIssue && (
                <Alert variant="danger" className="small mt-3 mb-0">
                    Your last payment didn't go through. Stripe will try again. Update your card to keep the paid plan.
                </Alert>
            )}

            {sub.cancelAtPeriodEnd && borrowed.length > freeBundles && (
                <div className="mt-3 d-flex flex-wrap align-items-center gap-2 small">
                    <span className="fw-semibold">Bundle to keep on the free plan:</span>
                    <Form.Select
                        size="sm"
                        style={{ maxWidth: 320 }}
                        value={sub.keepBundleId || ""}
                        onChange={(e) => changeKeep(e.target.value)}
                    >
                        <option value="" disabled>Decide automatically (most used)</option>
                        {borrowed.map((b) => (
                            <option key={b.bundleId} value={b.bundleId}>{b.bundle?.title || "Bundle"}</option>
                        ))}
                    </Form.Select>
                </div>
            )}

            <CancelPlanModal
                show={showCancel}
                onClose={() => setShowCancel(false)}
                borrowed={borrowed}
                usage={usage}
                freeBundles={freeBundles}
                onDone={onChanged}
            />
        </div>
    );
};

const LibraryPlanPanel = ({ data, onChanged }) => {
    const { usage, borrowed, upgradeAvailable, paidPlan, freePlan } = data;
    if (usage.plan === "paid") {
        return <PaidPlanCard usage={usage} borrowed={borrowed} freeBundles={freePlan?.activeBundles ?? 1} onChanged={onChanged} />;
    }
    if (upgradeAvailable) return <UpgradeCard paidPlan={paidPlan} />;
    return null;
};

export default LibraryPlanPanel;
