import React, { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button, Pagination, Spinner } from "react-bootstrap";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import API from "../../API";
import { Loader } from "../../lib/loader";
import "./library.scss";
import { trackClick } from "../../utility/analytics";
import { isUserLoggedIn, saveReturnAfterLogin } from "../../utility/authRedirect";
import {
    PLACEHOLDER_THUMB,
    HowLibraryWorks,
    ReplaceBundleModal,
    canUseLibrary,
    showLibraryError,
} from "./libraryShared";

const PAGE_SIZE = 12;

const SORT_OPTIONS = [
    { value: "latest", label: "Newest" },
    { value: "popular", label: "Most borrowed" },
    { value: "rating", label: "Top rated" },
    { value: "title", label: "Title A-Z" },
];

const EMPTY_FACETS = { subjects: [], concepts: [], grades: [], creators: [], categories: [] };

const getPageItems = (current, total) => {
    const pages = new Set([1, total, current - 1, current, current + 1]);
    const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
    const items = [];
    sorted.forEach((p, i) => {
        if (i > 0 && p - sorted[i - 1] > 1) items.push("ellipsis-" + p);
        items.push(p);
    });
    return items;
};

const LibraryCatalogue = () => {
    const navigate = useNavigate();
    const loggedIn = isUserLoggedIn();
    const isTeacher = canUseLibrary();

    // My Library se "Replace" -> ?replace=<bundleId>: is bundle ki jagah naya chuno
    const [searchParams, setSearchParams] = useSearchParams();
    const replaceId = searchParams.get("replace");

    const [items, setItems] = useState([]);
    const [enabled, setEnabled] = useState(true);
    const [loading, setLoading] = useState(true);
    const [facets, setFacets] = useState(EMPTY_FACETS);
    const [pagination, setPagination] = useState({ currentPage: 1, totalItems: 0, totalPages: 0 });
    const [page, setPage] = useState(1);

    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [filters, setFilters] = useState({ category: "", subjectId: "", conceptId: "", grade: "", teacherId: "" });
    const [sort, setSort] = useState("latest");

    // Teacher ki library state
    const [myLibrary, setMyLibrary] = useState(null);
    const [ownership, setOwnership] = useState({ purchased: new Set(), own: new Set() });
    const [borrowingId, setBorrowingId] = useState(null);
    const [replaceTarget, setReplaceTarget] = useState(null);

    const requestIdRef = useRef(0);

    useEffect(() => {
        const t = setTimeout(() => {
            const value = search.trim();
            if (value !== debouncedSearch) {
                setDebouncedSearch(value);
                setPage(1);
            }
        }, 400);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const fetchCatalogue = useCallback(async () => {
        const requestId = ++requestIdRef.current;
        try {
            setLoading(true);
            const params = { page, limit: PAGE_SIZE, sort, includeFacets: page === 1 ? 1 : undefined };
            if (debouncedSearch) params.search = debouncedSearch;
            Object.entries(filters).forEach(([k, v]) => {
                if (v) params[k] = v;
            });

            const res = await API.get("/library/catalogue", { params });
            if (requestId !== requestIdRef.current) return;

            setEnabled(res.data.enabled !== false);
            setItems(res.data.data || []);
            setPagination(res.data.pagination || { currentPage: 1, totalItems: 0, totalPages: 0 });
            if (res.data.facets) setFacets(res.data.facets);
        } catch (err) {
            if (requestId !== requestIdRef.current) return;
            toast.error(err.response?.data?.message || "Failed to load the library");
        } finally {
            if (requestId === requestIdRef.current) setLoading(false);
        }
    }, [page, sort, debouncedSearch, filters]);

    useEffect(() => {
        fetchCatalogue();
    }, [fetchCatalogue]);

    const fetchMyLibrary = useCallback(async () => {
        if (!isTeacher) return;
        try {
            const [lib, status] = await Promise.all([
                API.get("/library/me"),
                API.post("/user/marketplace-status").catch(() => null),
            ]);
            setMyLibrary(lib.data.data);
            if (status?.data) {
                setOwnership({
                    purchased: new Set((status.data.purchasedBundleIds || []).map(String)),
                    own: new Set((status.data.ownBundleIds || []).map(String)),
                });
            }
        } catch {
            // catalogue phir bhi chalega
        }
    }, [isTeacher]);

    useEffect(() => {
        fetchMyLibrary();
    }, [fetchMyLibrary]);

    const borrowedIds = new Set((myLibrary?.borrowed || []).map((b) => String(b.bundleId)));

    // Replace mode tabhi jab wo bundle sach me borrowed ho
    const replacingRow = replaceId
        ? (myLibrary?.borrowed || []).find((b) => String(b.bundleId) === String(replaceId))
        : null;

    const cancelReplace = () => {
        searchParams.delete("replace");
        setSearchParams(searchParams, { replace: true });
    };

    const handleReplaceWith = async (item) => {
        trackClick("library_replace_with_click", { bundle_id: item._id, replace_id: replaceId });
        const send = (confirm) =>
            API.post("/library/replace", { returnBundleId: replaceId, borrowBundleId: item._id, confirm });

        try {
            setBorrowingId(item._id);
            let res;
            try {
                res = await send(false);
            } catch (err) {
                // Students abhi purana bundle use kar rahe hain -> pehle poochho
                const data = err?.response?.data;
                if (data?.code !== "CONFIRM_REQUIRED") throw err;
                const ok = window.confirm(
                    `${data.data.warnings.join("\n")}\n\nStudents will lose access to "${replacingRow.bundle?.title}". Their progress is kept. Replace anyway?`
                );
                if (!ok) return;
                res = await send(true);
            }
            toast.success(res.data.message || "Bundle replaced");
            navigate("/my-library");
        } catch (err) {
            showLibraryError(err, "Failed to replace bundle");
        } finally {
            setBorrowingId(null);
        }
    };

    const setFilter = (key, value) => {
        setFilters((prev) => ({ ...prev, [key]: value }));
        setPage(1);
    };

    const resetFilters = () => {
        setSearch("");
        setDebouncedSearch("");
        setFilters({ category: "", subjectId: "", conceptId: "", grade: "", teacherId: "" });
        setSort("latest");
        setPage(1);
    };

    const hasFilters = search || sort !== "latest" || Object.values(filters).some(Boolean);

    const handleBorrow = async (item) => {
        trackClick("library_borrow_click", { bundle_id: item._id });

        if (!loggedIn) {
            saveReturnAfterLogin("/library");
            navigate("/login");
            return;
        }
        if (!isTeacher) {
            toast.info("The library is available for teacher accounts.");
            return;
        }

        try {
            setBorrowingId(item._id);
            const res = await API.post("/library/borrow", { bundleId: item._id });
            toast.success(res.data.message || "Added to My Library");
            await fetchMyLibrary();
            fetchCatalogue();
        } catch (err) {
            const { code } = showLibraryError(err, "Failed to borrow bundle");
            if (code === "ACTIVE_LIMIT_REACHED") setReplaceTarget(item);
            if (code === "ALREADY_BORROWED") fetchMyLibrary();
        } finally {
            setBorrowingId(null);
        }
    };

    const renderAction = (item) => {
        const id = String(item._id);

        if (ownership.own.has(id)) {
            return (
                <Button variant="outline-secondary" className="w-100" onClick={() => navigate("/mybundleList")}>
                    Your bundle
                </Button>
            );
        }
        if (ownership.purchased.has(id)) {
            return (
                <Button variant="outline-success" className="w-100" onClick={() => navigate(`/purchasedBundleDetails/${id}`)}>
                    <i className="bi bi-check2-circle me-1"></i>Purchased · Open
                </Button>
            );
        }
        if (borrowedIds.has(id)) {
            return (
                <Button variant="success" className="w-100" onClick={() => navigate(`/library/bundle/${id}`)}>
                    <i className="bi bi-bookmark-check me-1"></i>In My Library · Open
                </Button>
            );
        }
        if (replacingRow) {
            return (
                <Button
                    variant="warning"
                    className="w-100"
                    disabled={borrowingId === item._id}
                    onClick={() => handleReplaceWith(item)}
                >
                    {borrowingId === item._id ? <Spinner size="sm" /> : (<><i className="bi bi-arrow-left-right me-1"></i>Replace with this</>)}
                </Button>
            );
        }
        return (
            <Button
                variant="primary"
                className="w-100"
                disabled={borrowingId === item._id}
                onClick={() => handleBorrow(item)}
            >
                {borrowingId === item._id ? <Spinner size="sm" /> : (<><i className="bi bi-bookmark-plus me-1"></i>Borrow</>)}
            </Button>
        );
    };

    return (
        <div className="lib-page">
        <div className="container py-4 py-lg-5">
            {/* Hero */}
            <div className="lib-hero mb-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                    <div style={{ maxWidth: 720 }}>
                        <div className="lib-chip-row mb-2">
                            {isTeacher && myLibrary ? (
                                <>
                                    {/* Borrow se pehle teacher ko yahi 2 baatein chahiye */}
                                    <span className="lib-hero-chip">
                                        <i className="bi bi-bookmark-check"></i>
                                        {myLibrary.usage.activeBundles} of {myLibrary.usage.maxActiveBundles} bundle
                                        {myLibrary.usage.maxActiveBundles === 1 ? "" : "s"} in use
                                        {myLibrary.usage.activeBundles >= myLibrary.usage.maxActiveBundles && " · return one to borrow"}
                                    </span>
                                    <span className="lib-hero-chip">
                                        <i className="bi bi-arrow-left-right"></i>
                                        {myLibrary.usage.firstBorrowFree
                                            ? "First borrow is free"
                                            : myLibrary.usage.replacementsUnlimited
                                                ? "Unlimited swaps"
                                                : `${myLibrary.usage.remainingReplacements} of ${myLibrary.usage.monthlyReplacements} swaps left`}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span className="lib-hero-chip"><i className="bi bi-gift"></i>Free for teachers</span>
                                    <span className="lib-hero-chip"><i className="bi bi-patch-question"></i>Quizzes, FAQs & Did You Know</span>
                                </>
                            )}
                        </div>
                        <h3 className="fw-bold">Kridemy Library</h3>
                        <div className="lib-hero-sub mt-1">
                            Borrow ready-made educational comic bundles for your classroom. Your students read and play them in the app.
                        </div>
                    </div>
                    {isTeacher && (
                        <Button variant="light" onClick={() => navigate("/my-library")}>
                            <i className="bi bi-collection me-1"></i>My Library
                        </Button>
                    )}
                </div>
            </div>

            {isTeacher && myLibrary && (
                <>
                    <HowLibraryWorks usage={myLibrary.usage} defaultOpen={myLibrary.borrowed.length === 0} />
                </>
            )}

            {replacingRow && (
                <div className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <span>
                        <i className="bi bi-arrow-left-right me-1"></i>
                        Choose a bundle to replace <strong>"{replacingRow.bundle?.title}"</strong>.
                        {!myLibrary.usage.replacementsUnlimited &&
                            ` This uses 1 swap (${myLibrary.usage.remainingReplacements} left). Student progress is kept.`}
                    </span>
                    <Button size="sm" variant="outline-dark" onClick={cancelReplace}>Cancel</Button>
                </div>
            )}

            {!loggedIn && (
                <div className="alert alert-info py-2 small">
                    Every teacher gets the free library plan automatically: 1 bundle at a time, 5 swaps a month and up
                    to 20 students. <Link to="/signup">Create a free account</Link> or <Link to="/login">log in</Link> to borrow.
                </div>
            )}

            {!enabled ? (
                <div className="text-center py-5 text-muted">The library is not available right now. Please check back soon.</div>
            ) : (
                <>
                    {/* Filters */}
                    <div className="row g-2 mb-3">
                        <div className="col-12 col-lg-4">
                            <input
                                type="search"
                                className="form-control"
                                placeholder="Search bundle, comic, concept or creator..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>
                        {facets.categories.length > 0 && (
                            <div className="col-6 col-md-4 col-lg-2">
                                <select className="form-select" value={filters.category} onChange={(e) => setFilter("category", e.target.value)}>
                                    <option value="">All categories</option>
                                    {facets.categories.map((c) => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </div>
                        )}
                        <div className="col-6 col-md-4 col-lg-2">
                            <select className="form-select" value={filters.subjectId} onChange={(e) => setFilter("subjectId", e.target.value)}>
                                <option value="">All subjects</option>
                                {facets.subjects.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                            </select>
                        </div>
                        <div className="col-6 col-md-4 col-lg-2">
                            <select className="form-select" value={filters.conceptId} onChange={(e) => setFilter("conceptId", e.target.value)}>
                                <option value="">All concepts</option>
                                {facets.concepts.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                            </select>
                        </div>
                        <div className="col-6 col-md-4 col-lg-2">
                            <select className="form-select" value={filters.grade} onChange={(e) => setFilter("grade", e.target.value)}>
                                <option value="">All grades</option>
                                {facets.grades.map((g) => <option key={g} value={g}>{g}</option>)}
                            </select>
                        </div>
                        <div className="col-6 col-md-4 col-lg-2">
                            <select className="form-select" value={filters.teacherId} onChange={(e) => setFilter("teacherId", e.target.value)}>
                                <option value="">All creators</option>
                                {facets.creators.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                            </select>
                        </div>
                        <div className="col-6 col-md-4 col-lg-2">
                            <select className="form-select" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
                                {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="d-flex justify-content-between align-items-center mb-3">
                        <div className="text-muted small">
                            {pagination.totalItems > 0 && `${pagination.totalItems} bundle${pagination.totalItems === 1 ? "" : "s"}`}
                        </div>
                        {hasFilters && (
                            <Button variant="outline-secondary" size="sm" onClick={resetFilters}>Reset</Button>
                        )}
                    </div>

                    {/* Filter / page badalne par: purane cards ke upar loader */}
                    {loading && <Loader />}

                    {loading && items.length === 0 ? (
                        <div style={{ minHeight: 300 }} />
                    ) : items.length === 0 ? (
                        <div className="text-center py-5 text-muted">
                            {hasFilters ? "No bundles match your filters." : "The library is empty right now."}
                        </div>
                    ) : (
                        <>
                            <div className="row g-4">
                                {items.map((item) => (
                                    <div key={item._id} className="col-xl-3 col-lg-4 col-md-6">
                                        <div className="lib-panel overflow-hidden h-100 d-flex flex-column">
                                            <div
                                                role="button"
                                                className="position-relative"
                                                onClick={() => navigate(`/library/bundle/${item._id}`)}
                                            >
                                                <img
                                                    src={item.thumbnail || PLACEHOLDER_THUMB}
                                                    alt={item.title}
                                                    className="w-100"
                                                    style={{ height: 170, objectFit: "cover" }}
                                                />
                                                {item.category && (
                                                    <Badge bg="dark" className="position-absolute top-0 start-0 m-2">{item.category}</Badge>
                                                )}
                                                {item.featured && (
                                                    <Badge bg="warning" text="dark" className="position-absolute top-0 end-0 m-2">
                                                        <i className="bi bi-star-fill me-1"></i>Featured
                                                    </Badge>
                                                )}
                                            </div>
                                            <div className="p-3 d-flex flex-column flex-grow-1">
                                                <Link to={`/library/bundle/${item._id}`} className="fw-bold text-capitalize text-dark text-decoration-none mb-1">
                                                    {item.title}
                                                </Link>
                                                <div className="text-muted small mb-1">By {item.creator?.name || "Kridemy"}</div>
                                                <div className="text-muted small mb-2">
                                                    {item.comicsCount} comic{item.comicsCount === 1 ? "" : "s"} · {item.subjectName}
                                                    {item.grade ? ` · Grade ${item.grade}` : ""}
                                                </div>
                                                <div className="d-flex flex-wrap gap-1 mb-3">
                                                    {item.hasQuiz && <Badge bg="light" text="dark" className="border">Quiz</Badge>}
                                                    <Badge bg="light" text="dark" className="border">FAQs & Did You Know</Badge>
                                                    {item.activeBorrowers > 0 && (
                                                        <Badge bg="light" text="dark" className="border">
                                                            {item.activeBorrowers} teacher{item.activeBorrowers === 1 ? "" : "s"} using
                                                        </Badge>
                                                    )}
                                                </div>

                                                <div className="mt-auto d-grid gap-2">
                                                    {renderAction(item)}
                                                    {item.canBuyPermanently && !ownership.own.has(String(item._id)) && !ownership.purchased.has(String(item._id)) && (
                                                        <Button
                                                            variant="link"
                                                            size="sm"
                                                            className="text-decoration-none"
                                                            onClick={() => {
                                                                trackClick("library_buy_permanent_click", { bundle_id: item._id });
                                                                navigate(`/marketPlaceDetails/${item._id}`);
                                                            }}
                                                        >
                                                            Buy permanently · ${item.price} (with PDF)
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {pagination.totalPages > 1 && (
                                <div className="d-flex justify-content-center mt-5">
                                    <Pagination className="mb-0">
                                        <Pagination.Prev disabled={page <= 1} onClick={() => setPage(page - 1)} />
                                        {getPageItems(page, pagination.totalPages).map((p) =>
                                            typeof p === "string" ? (
                                                <Pagination.Ellipsis key={p} disabled />
                                            ) : (
                                                <Pagination.Item key={p} active={p === page} onClick={() => setPage(p)}>{p}</Pagination.Item>
                                            )
                                        )}
                                        <Pagination.Next disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)} />
                                    </Pagination>
                                </div>
                            )}
                        </>
                    )}
                </>
            )}

            <ReplaceBundleModal
                show={!!replaceTarget}
                newBundle={replaceTarget}
                onClose={() => setReplaceTarget(null)}
                onReplaced={() => {
                    fetchMyLibrary();
                    fetchCatalogue();
                }}
            />
        </div>
        </div>
    );
};

export default LibraryCatalogue;
