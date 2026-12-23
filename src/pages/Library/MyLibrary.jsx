import React, { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Table } from "react-bootstrap";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import LibraryPlanPanel, { LIBRARY_PRICE_LABEL, startLibraryCheckout } from "./LibraryPlanPanel";
import API from "../../API";
import { Loader } from "../../lib/loader";
import "./library.scss";
import { trackClick } from "../../utility/analytics";
import {
    PLACEHOLDER_THUMB,
    HowLibraryWorks,
    ReturnBundleModal,
    canUseLibrary,
    formatDate,
    showLibraryError,
} from "./libraryShared";

const MyLibrary = () => {
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [returnTarget, setReturnTarget] = useState(null);

    const fetchLibrary = useCallback(async () => {
        try {
            setLoading(true);
            const res = await API.get("/library/me");
            setData(res.data.data);
        } catch (err) {
            showLibraryError(err, "Failed to load My Library");
        } finally {
            setLoading(false);
        }
    }, []);

    // Stripe checkout se wapas: ?checkout=success&session_id=... | ?checkout=cancelled
    const [searchParams, setSearchParams] = useSearchParams();
    useEffect(() => {
        const checkout = searchParams.get("checkout");
        const sessionId = searchParams.get("session_id");
        if (!checkout) {
            fetchLibrary();
            return;
        }
        setSearchParams({}, { replace: true });

        if (checkout === "cancelled") {
            toast.info("Checkout cancelled. You are still on the free plan.");
            fetchLibrary();
            return;
        }

        (async () => {
            try {
                setLoading(true);
                const res = await API.post("/library/subscription/confirm", { sessionId });
                if (res.data.data?.pending) {
                    toast.info("Payment is processing. Your plan will update in a moment.");
                } else {
                    toast.success("Welcome to the Paid Library plan!");
                }
            } catch (err) {
                toast.info(err.response?.data?.message || "Your plan will update in a moment.");
            } finally {
                fetchLibrary();
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!canUseLibrary()) {
        return <div className="container py-5 text-center text-muted">My Library is available for teacher accounts.</div>;
    }

    if (loading && !data) return <Loader />;

    if (!data) {
        return (
            <div className="container py-5 text-center">
                <Button onClick={fetchLibrary}>Try again</Button>
            </div>
        );
    }

    const { usage, borrowed, students, enabled, upgradeAvailable } = data;
    const isFull = usage.activeBundles >= usage.maxActiveBundles;
    const noReplacementsLeft = !usage.firstBorrowFree && !usage.replacementsUnlimited && usage.remainingReplacements <= 0;

    return (
        <div className="lib-page">
        {/* Return ke baad refresh: purana data dikhta rahe, upar loader */}
        {loading && <Loader />}
        <div className="container py-4 py-lg-5">
            {/* Hero */}
            <div className="lib-hero mb-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                    <div>
                        <div className="lib-chip-row mb-2">
                            <span className="lib-hero-chip"><i className={`bi ${usage.plan === "paid" ? "bi-gem" : "bi-gift"}`}></i>{usage.plan === "paid" ? "Paid library plan" : "Free library plan"}</span>
                            {usage.plan !== "paid" && (
                                <span className="lib-hero-chip"><i className="bi bi-credit-card-2-front"></i>No card needed</span>
                            )}
                        </div>
                        <h3 className="fw-bold">My Library</h3>
                        <div className="lib-hero-sub mt-1">Bundles you have borrowed from the Kridemy Library for your students.</div>
                    </div>
                    <div className="d-flex flex-wrap gap-2">
                        <Button variant="light" onClick={() => navigate("/library")} disabled={!enabled}>
                            <i className="bi bi-search me-1"></i>Browse library
                        </Button>
                        <Button variant="outline-light" onClick={() => navigate("/institute-dashboard")}>
                            <i className="bi bi-people me-1"></i>Students
                        </Button>
                    </div>
                </div>
            </div>

            {/* Summary cards */}
            <div className="row g-3 mb-3">
                {[
                    [
                        "purple", usage.plan === "paid" ? "bi-gem" : "bi-award", "Current plan",
                        usage.plan === "paid" ? "Paid library" : "Free library",
                        usage.plan === "paid" ? LIBRARY_PRICE_LABEL : "$0 · no card needed",
                    ],
                    [isFull ? "orange" : "green", "bi-bookmark-check", "Active bundles", `${usage.activeBundles} / ${usage.maxActiveBundles}`, isFull ? "Return one to borrow another" : "You can borrow more"],
                    [
                        noReplacementsLeft ? "pink" : "blue",
                        "bi-arrow-left-right",
                        "Swaps left this month",
                        usage.replacementsUnlimited ? "Unlimited" : `${usage.remainingReplacements} of ${usage.monthlyReplacements}`,
                        usage.firstBorrowFree ? "Your first borrow doesn't use a swap" : `Back to ${usage.monthlyReplacements} on ${formatDate(usage.replacementsResetAt)}`,
                    ],
                    [
                        students.overLimit ? "pink" : "teal",
                        "bi-people",
                        "Students",
                        `${students.count}${students.limit ? ` / ${students.limit}` : ""}`,
                        students.limit ? "Plan student limit" : "No limit",
                    ],
                ].map(([tone, icon, label, value, sub]) => (
                    <div className="col-6 col-lg-3" key={label}>
                        <div className={`lib-stat lib-tone-${tone}`}>
                            <span className="lib-icon"><i className={`bi ${icon}`}></i></span>
                            <div className="min-w-0">
                                <div className="lib-stat-label">{label}</div>
                                <div className="lib-stat-value">{value}</div>
                                <div className="lib-stat-sub">{sub}</div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {!enabled && (
                <Alert variant="secondary">The library is paused right now. Your current bundles keep working, but you can't borrow new ones.</Alert>
            )}

            {students.overLimit && (
                <Alert variant="danger">
                    You have more students than your plan allows ({students.limit}). Extra students can't open library bundles until
                    you remove some students or upgrade. No student has been deleted.
                </Alert>
            )}

            {noReplacementsLeft && (
                <Alert variant="warning" className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <span>
                        You've used all {usage.monthlyReplacements} swaps this month. You can swap again from {formatDate(usage.replacementsResetAt)}.
                    </span>
                    {upgradeAvailable && (
                        <Button size="sm" variant="warning" onClick={() => startLibraryCheckout("swaps_exhausted")}>
                            Upgrade for unlimited swaps
                        </Button>
                    )}
                </Alert>
            )}

            <LibraryPlanPanel data={data} onChanged={fetchLibrary} />

            <HowLibraryWorks usage={usage} defaultOpen={borrowed.length === 0} />

            {/* Borrowed table */}
            <div className="lib-panel overflow-hidden">
                {borrowed.length === 0 ? (
                    <div className="text-center py-5">
                        <h6 className="mb-2">No borrowed bundles yet</h6>
                        <p className="text-muted small mb-3">
                            Pick a ready-made bundle from the library. {usage.firstBorrowFree && "Your first borrow is free and doesn't use a swap."}
                        </p>
                        <Button onClick={() => navigate("/library")} disabled={!enabled}>Browse library</Button>
                    </div>
                ) : (
                    <Table responsive hover className="lib-table align-middle">
                        <thead>
                            <tr>
                                <th>Bundle</th>
                                <th className="text-center">Comics</th>
                                <th>Date borrowed</th>
                                <th className="text-center">Student activity</th>
                                <th className="text-end">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {borrowed.map((row) => (
                                <tr key={row.borrowId}>
                                    <td style={{ minWidth: 240 }}>
                                        <div className="d-flex align-items-center gap-3">
                                            <img
                                                src={row.bundle?.thumbnail || PLACEHOLDER_THUMB}
                                                alt=""
                                                className="rounded"
                                                style={{ width: 64, height: 44, objectFit: "cover" }}
                                            />
                                            <div className="min-w-0">
                                                <div className="fw-semibold text-capitalize">{row.bundle?.title || "Unavailable bundle"}</div>
                                                <div className="small text-muted">
                                                    By {row.bundle?.creator || "Kridemy"}
                                                    {!row.stillInLibrary && (
                                                        <Badge bg="secondary" className="ms-2">No longer in library</Badge>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="text-center">{row.bundle?.comicsCount ?? "-"}</td>
                                    <td>{formatDate(row.borrowedAt)}</td>
                                    <td className="text-center">
                                        <span className="lib-num">{row.studentActivity}</span>{" "}
                                        <span className="text-muted small">student{row.studentActivity === 1 ? "" : "s"}</span>
                                    </td>
                                    <td className="text-end" style={{ minWidth: 260 }}>
                                        <div className="d-inline-flex flex-wrap justify-content-end gap-2">
                                            <Button
                                                size="sm"
                                                variant="outline-primary"
                                                onClick={() => navigate(`/library/bundle/${row.bundleId}`)}
                                            >
                                                Open
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="outline-secondary"
                                                disabled={noReplacementsLeft || !enabled}
                                                title={noReplacementsLeft ? "No swaps left this month" : "Swap for another bundle"}
                                                onClick={() => {
                                                    trackClick("my_library_replace_click", { bundle_id: row.bundleId });
                                                    navigate(`/library?replace=${row.bundleId}`);
                                                }}
                                            >
                                                Replace
                                            </Button>
                                            {row.bundle?.canBuyPermanently && (
                                                <Button
                                                    size="sm"
                                                    variant="outline-success"
                                                    onClick={() => navigate(`/marketPlaceDetails/${row.bundleId}`)}
                                                >
                                                    Buy ${row.bundle.price}
                                                </Button>
                                            )}
                                            <Button
                                                size="sm"
                                                variant="outline-danger"
                                                onClick={() => setReturnTarget({ _id: row.bundleId, title: row.bundle?.title })}
                                            >
                                                Return
                                            </Button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                )}
            </div>

            <div className="small text-muted mt-3">
                Borrowed bundles work in the student app and are tracked in your Class Dashboard. PDF downloads are available
                only for bundles you buy permanently. Your own and purchased bundles don't count towards the library limit.
            </div>

            <ReturnBundleModal
                show={!!returnTarget}
                bundle={returnTarget}
                onClose={() => setReturnTarget(null)}
                onReturned={fetchLibrary}
            />
        </div>
        </div>
    );
};

export default MyLibrary;
