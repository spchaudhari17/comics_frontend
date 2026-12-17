import React, { useCallback, useEffect, useState } from "react";
import { Badge, Button, Spinner } from "react-bootstrap";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import API from "../../API";
import { trackClick } from "../../utility/analytics";
import {
    PLACEHOLDER_THUMB,
    ReplaceBundleModal,
    ReturnBundleModal,
    canUseLibrary,
    formatDate,
    showLibraryError,
} from "./libraryShared";

const LibraryBundleDetails = () => {
    const { id } = useParams();
    const navigate = useNavigate();

    const [bundle, setBundle] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [borrowing, setBorrowing] = useState(false);
    const [showReturn, setShowReturn] = useState(false);
    const [showReplace, setShowReplace] = useState(false);

    const fetchBundle = useCallback(async () => {
        try {
            setLoading(true);
            setError("");
            const res = await API.get(`/library/bundle/${id}`);
            setBundle(res.data.data);
        } catch (err) {
            setError(err.response?.data?.message || "Failed to load this bundle");
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        fetchBundle();
    }, [fetchBundle]);

    if (!canUseLibrary()) {
        return <div className="container py-5 text-center text-muted">The library is available for teacher accounts.</div>;
    }

    if (loading) {
        return (
            <div className="container py-5 text-center">
                <Spinner size="sm" className="me-2" />Loading bundle...
            </div>
        );
    }

    if (error || !bundle) {
        return (
            <div className="container py-5 text-center">
                <p className="text-muted">{error || "Bundle not found"}</p>
                <Button onClick={() => navigate("/library")}>Back to library</Button>
            </div>
        );
    }

    // Padh sakte hain: borrowed, apna ya khareeda hua
    const canRead = bundle.isBorrowed || !!bundle.ownership;

    const handleBorrow = async () => {
        trackClick("library_borrow_click", { bundle_id: bundle._id, location: "details" });
        try {
            setBorrowing(true);
            const res = await API.post("/library/borrow", { bundleId: bundle._id });
            toast.success(res.data.message || "Added to My Library");
            fetchBundle();
        } catch (err) {
            const { code } = showLibraryError(err, "Failed to borrow bundle");
            if (code === "ACTIVE_LIMIT_REACHED") setShowReplace(true);
        } finally {
            setBorrowing(false);
        }
    };

    return (
        <div className="container py-4 py-lg-5">
            <Button variant="link" className="px-0 mb-3 text-decoration-none" onClick={() => navigate(-1)}>
                <i className="bi bi-arrow-left me-1"></i>Back
            </Button>

            <div className="row g-4">
                <div className="col-lg-5">
                    <img
                        src={bundle.thumbnail || PLACEHOLDER_THUMB}
                        alt={bundle.title}
                        className="w-100 rounded-4 shadow-sm"
                        style={{ maxHeight: 360, objectFit: "cover" }}
                    />
                </div>

                <div className="col-lg-7">
                    <div className="d-flex flex-wrap gap-2 mb-2">
                        <Badge bg="primary">Kridemy Library</Badge>
                        {bundle.category && <Badge bg="dark">{bundle.category}</Badge>}
                        {bundle.isBorrowed && <Badge bg="success">In My Library since {formatDate(bundle.borrowedAt)}</Badge>}
                        {bundle.ownership === "purchased" && <Badge bg="success">Purchased</Badge>}
                        {bundle.ownership === "own" && <Badge bg="secondary">Your bundle</Badge>}
                    </div>

                    <h3 className="fw-bold text-capitalize">{bundle.title}</h3>
                    <div className="text-muted mb-3">
                        Created by {bundle.creator?.name || "Kridemy"} · {bundle.comics.length} comic{bundle.comics.length === 1 ? "" : "s"}
                    </div>

                    {bundle.description && <p className="mb-3" style={{ whiteSpace: "pre-line" }}>{bundle.description}</p>}

                    <ul className="small text-muted ps-3 mb-4">
                        <li>Students can read the comics and play quizzes, FAQs and Did You Know in the student app.</li>
                        <li>Activity shows up in your Class Dashboard.</li>
                        <li>Borrowed bundles don't include PDF downloads.</li>
                    </ul>

                    <div className="d-flex flex-wrap gap-2">
                        {bundle.isBorrowed ? (
                            <Button variant="outline-danger" onClick={() => setShowReturn(true)}>
                                <i className="bi bi-box-arrow-left me-1"></i>Return bundle
                            </Button>
                        ) : !bundle.ownership ? (
                            <Button variant="primary" onClick={handleBorrow} disabled={borrowing}>
                                {borrowing ? <Spinner size="sm" /> : (<><i className="bi bi-bookmark-plus me-1"></i>Borrow / Add to My Library</>)}
                            </Button>
                        ) : null}

                        {bundle.canBuyPermanently && (
                            <Button
                                variant="outline-success"
                                onClick={() => {
                                    trackClick("library_buy_permanent_click", { bundle_id: bundle._id, location: "details" });
                                    navigate(`/marketPlaceDetails/${bundle._id}`);
                                }}
                            >
                                Buy permanently · ${bundle.price}
                            </Button>
                        )}

                        <Button variant="outline-secondary" onClick={() => navigate("/my-library")}>My Library</Button>
                    </div>
                </div>
            </div>

            <h5 className="fw-bold mt-5 mb-3">Comics in this bundle</h5>
            <div className="row g-3">
                {bundle.comics.map((comic) => (
                    <div key={comic._id} className="col-xl-3 col-lg-4 col-sm-6">
                        <div className="border rounded-4 overflow-hidden h-100 d-flex flex-column bg-white">
                            <img
                                src={comic.thumbnail || PLACEHOLDER_THUMB}
                                alt={comic.title}
                                className="w-100"
                                style={{ height: 150, objectFit: "cover", filter: canRead ? "none" : "blur(1px)" }}
                            />
                            <div className="p-3 d-flex flex-column flex-grow-1">
                                <div className="fw-semibold text-capitalize mb-1">{comic.title}</div>
                                <div className="small text-muted mb-2">
                                    {comic.conceptName} · {comic.pageCount} page{comic.pageCount === 1 ? "" : "s"}
                                    {comic.hasQuiz ? " · Quiz" : ""}
                                </div>
                                {canRead ? (
                                    <Button
                                        size="sm"
                                        variant="outline-primary"
                                        className="mt-auto"
                                        onClick={() =>
                                            navigate(`/comic-reader/${comic._id}`, { state: { from: `/library/bundle/${bundle._id}` } })
                                        }
                                    >
                                        Read
                                    </Button>
                                ) : (
                                    <div className="small text-muted mt-auto">
                                        <i className="bi bi-lock me-1"></i>Borrow to read
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <ReturnBundleModal
                show={showReturn}
                bundle={{ _id: bundle._id, title: bundle.title }}
                onClose={() => setShowReturn(false)}
                onReturned={fetchBundle}
            />
            <ReplaceBundleModal
                show={showReplace}
                newBundle={{ _id: bundle._id, title: bundle.title }}
                onClose={() => setShowReplace(false)}
                onReplaced={fetchBundle}
            />
        </div>
    );
};

export default LibraryBundleDetails;
