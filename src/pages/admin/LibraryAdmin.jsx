import React, { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button, Form, Modal, Pagination, Spinner, Tab, Table, Tabs } from "react-bootstrap";
import { toast } from "react-toastify";
import API from "../../API";
import { Loader } from "../../lib/loader";
import "../Library/library.scss";

const PLACEHOLDER = "https://via.placeholder.com/80x56?text=K";
const fmt = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "-");
const errMsg = (err, fallback) => err?.response?.data?.message || fallback;

const SimplePager = ({ page, totalPages, onChange }) =>
    totalPages > 1 ? (
        <Pagination className="mb-0 justify-content-center mt-3">
            <Pagination.Prev disabled={page <= 1} onClick={() => onChange(page - 1)} />
            <Pagination.Item active>{page} / {totalPages}</Pagination.Item>
            <Pagination.Next disabled={page >= totalPages} onClick={() => onChange(page + 1)} />
        </Pagination>
    ) : null;

// =====================================================================
// Settings: library ON/OFF, free / paid limits, categories
// =====================================================================
const UNLIMITED = -1;

const PLAN_FIELDS = [
    {
        key: "activeBundles",
        label: "Bundles at a time",
        unit: "bundles",
        min: 1,
        help: "How many library bundles a teacher can keep borrowed together. To get another, they return one.",
    },
    {
        key: "monthlyReplacements",
        label: "Swaps per month",
        unit: "swaps",
        min: 0,
        allowUnlimited: true,
        help: "How many times a teacher can return a bundle and borrow a different one each month. The very first borrow is free. Resets every month on the date the teacher signed up (e.g. signed up 18th → resets on the 18th).",
    },
    {
        key: "studentLimit",
        label: "Students per teacher",
        unit: "students",
        min: 1,
        help: "How many students a teacher can add and give library access. If a teacher has a bigger subscription, that higher limit is kept.",
    },
];

const PLAN_INFO = {
    free: {
        title: "Free plan",
        price: "$0",
        badge: { bg: "success", text: "Live" },
        note: "Every teacher gets this automatically. No card, no sign-up step.",
    },
    paid: {
        title: "Paid plan",
        price: "$4.99 / month",
        badge: { bg: "primary", text: "Live · Stripe" },
        note: "Teachers who subscribe through Stripe. Billing and cancellations are handled automatically.",
    },
};

// Teacher ko kya dikhega - ek line
const planSummary = (p) => {
    const n = (v) => Number(v);
    const swaps = n(p.monthlyReplacements) === UNLIMITED ? "unlimited swaps" : `${n(p.monthlyReplacements)} swap${n(p.monthlyReplacements) === 1 ? "" : "s"} a month`;
    return `${n(p.activeBundles)} bundle${n(p.activeBundles) === 1 ? "" : "s"} at a time · ${swaps} · up to ${n(p.studentLimit)} students`;
};

const fieldError = (field, value) => {
    if (field.allowUnlimited && Number(value) === UNLIMITED) return "";
    if (value === "" || value === null || !Number.isInteger(Number(value))) return "Enter a whole number";
    if (Number(value) < field.min) return `Minimum is ${field.min}`;
    return "";
};

const SettingsPanel = ({ settings, onSaved, onRetry }) => {
    const [form, setForm] = useState(null);
    const [newCategory, setNewCategory] = useState("");
    const [saving, setSaving] = useState(false);
    const [confirmOff, setConfirmOff] = useState(false);

    const reset = () => settings && setForm(JSON.parse(JSON.stringify(settings)));

    useEffect(() => {
        reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings]);

    // Settings load nahi hui (backend me library API nahi / server band) -> khali tab ki jagah message
    if (!form) {
        return (
            <div className="border rounded-4 p-4 bg-white text-center">
                <div className="fw-semibold mb-1">Library settings could not be loaded.</div>
                <div className="small text-muted mb-3">
                    Make sure the backend with the Library update is running and the frontend API URL points to it.
                </div>
                <Button size="sm" variant="outline-primary" onClick={onRetry}>Retry</Button>
            </div>
        );
    }

    // "5" (typed) aur 5 (saved) ko same maano
    const normalize = (s) =>
        JSON.stringify({
            enabled: !!s.enabled,
            plans: ["free", "paid"].map((plan) => PLAN_FIELDS.map(({ key }) => Number(s.plans[plan][key]))),
            categories: s.categories,
        });
    const dirty = normalize(form) !== normalize(settings);
    const errors = ["free", "paid"].flatMap((plan) =>
        PLAN_FIELDS.map((f) => fieldError(f, form.plans[plan][f.key])).filter(Boolean)
    );

    const setPlan = (plan, key, value) =>
        setForm((f) => ({ ...f, plans: { ...f.plans, [plan]: { ...f.plans[plan], [key]: value } } }));

    const addCategory = () => {
        const c = newCategory.trim();
        if (!c) return;
        if (form.categories.some((x) => x.toLowerCase() === c.toLowerCase())) {
            toast.info(`"${c}" already exists`);
            return;
        }
        setForm((f) => ({ ...f, categories: [...f.categories, c] }));
        setNewCategory("");
    };

    const save = async () => {
        try {
            setSaving(true);
            const toNum = (p) => Object.fromEntries(PLAN_FIELDS.map(({ key }) => [key, Number(p[key])]));
            const res = await API.put("/admin/library/settings", {
                enabled: form.enabled,
                plans: { free: toNum(form.plans.free), paid: toNum(form.plans.paid) },
                categories: form.categories,
            });
            toast.success("Library settings saved");
            onSaved(res.data.data);
        } catch (err) {
            toast.error(errMsg(err, "Failed to save settings"));
        } finally {
            setSaving(false);
        }
    };

    const removedCategories = (settings.categories || []).filter((c) => !form.categories.includes(c));

    return (
        <div className="d-flex flex-column gap-3">
            {/* ---------- 1. Library ON / OFF ---------- */}
            <div className={`lib-section lib-tone-green ${form.enabled ? "" : "is-off"}`}>
                <div className="d-flex flex-wrap justify-content-between align-items-start gap-3">
                    <div style={{ maxWidth: 640 }}>
                        <div className="lib-section-head">
                            <span className="lib-section-num">1</span>
                            <span className="lib-section-title">Library status</span>
                            <Badge bg={form.enabled ? "success" : "danger"} pill className="px-3">
                                <i className={`bi ${form.enabled ? "bi-broadcast" : "bi-pause-circle"} me-1`}></i>
                                {form.enabled ? "ON" : "OFF"}
                            </Badge>
                        </div>
                        <div className="small text-muted">
                            {form.enabled
                                ? "Teachers can browse the library and borrow bundles. Teachers without a subscription can add students up to the free limit."
                                : "The catalogue is hidden and nobody can borrow. Bundles already borrowed keep working, so classes are not interrupted."}
                        </div>
                    </div>
                    <Form.Check
                        type="switch"
                        id="library-enabled"
                        className="fs-4 m-0"
                        checked={form.enabled}
                        aria-label="Library on or off"
                        onChange={(e) => (e.target.checked ? setForm((f) => ({ ...f, enabled: true })) : setConfirmOff(true))}
                    />
                </div>
            </div>

            {/* ---------- 2. Plan limits ---------- */}
            <div className="lib-section lib-tone-purple">
                <div className="lib-section-head">
                    <span className="lib-section-num">2</span>
                    <span className="lib-section-title">Plan limits</span>
                </div>
                <div className="small text-muted mb-3">
                    Changes apply to all teachers on that plan as soon as you save. Lowering a limit never takes away bundles a
                    teacher already has; they just can't borrow more until they are under the new limit.
                </div>

                <div className="row g-3">
                    {["free", "paid"].map((plan) => {
                        const info = PLAN_INFO[plan];
                        const p = form.plans[plan];
                        return (
                            <div className="col-lg-6" key={plan}>
                                <div className={`lib-plan ${plan === "paid" ? "is-paid lib-tone-purple" : "is-free lib-tone-green"}`}>
                                    <div className="d-flex justify-content-between align-items-start mb-2">
                                        <div className="d-flex align-items-center gap-2">
                                            <span className="lib-icon">
                                                <i className={`bi ${plan === "paid" ? "bi-gem" : "bi-gift"}`}></i>
                                            </span>
                                            <div>
                                                <div className="fw-bold">{info.title}</div>
                                                <div className="lib-plan-price">{info.price}</div>
                                            </div>
                                        </div>
                                        <Badge bg={info.badge.bg} pill className="px-3">{info.badge.text}</Badge>
                                    </div>
                                    <div className="small text-muted mb-3">{info.note}</div>

                                    {PLAN_FIELDS.map((field) => {
                                        const value = p[field.key];
                                        const unlimited = field.allowUnlimited && Number(value) === UNLIMITED;
                                        const error = fieldError(field, value);
                                        return (
                                            <Form.Group className="mb-3" key={field.key}>
                                                <Form.Label className="small fw-semibold mb-1">{field.label}</Form.Label>
                                                <div className="d-flex align-items-center gap-3 flex-wrap">
                                                    <div className="input-group input-group-sm" style={{ maxWidth: 200 }}>
                                                        <Form.Control
                                                            type="number"
                                                            min={field.min}
                                                            step="1"
                                                            disabled={unlimited}
                                                            isInvalid={!!error}
                                                            value={unlimited ? "" : value}
                                                            placeholder={unlimited ? "Unlimited" : ""}
                                                            onChange={(e) => setPlan(plan, field.key, e.target.value)}
                                                        />
                                                        <span className="input-group-text">{field.unit}</span>
                                                    </div>
                                                    {field.allowUnlimited && (
                                                        <Form.Check
                                                            type="checkbox"
                                                            id={`${plan}-${field.key}-unlimited`}
                                                            label="Unlimited"
                                                            className="small m-0"
                                                            checked={unlimited}
                                                            onChange={(e) =>
                                                                setPlan(plan, field.key, e.target.checked ? UNLIMITED : (settings.plans[plan][field.key] > 0 ? settings.plans[plan][field.key] : 5))
                                                            }
                                                        />
                                                    )}
                                                </div>
                                                {error ? (
                                                    <div className="small text-danger mt-1">{error}</div>
                                                ) : (
                                                    <div className="small text-muted mt-1">{field.help}</div>
                                                )}
                                            </Form.Group>
                                        );
                                    })}

                                    {!PLAN_FIELDS.some((f) => fieldError(f, p[f.key])) && (
                                        <div className="lib-preview">
                                            <i className="bi bi-eye me-1 text-primary"></i>
                                            <span className="text-muted">Teachers will see:</span> <strong>{planSummary(p)}</strong>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* ---------- 3. Categories ---------- */}
            <div className="lib-section lib-tone-orange">
                <div className="lib-section-head">
                    <span className="lib-section-num">3</span>
                    <span className="lib-section-title">Categories</span>
                </div>
                <div className="small text-muted mb-3">
                    Groups that help teachers find bundles (for example Science, Maths, English). After saving, pick a category
                    for each bundle in the <strong>Library bundles</strong> tab. Teachers can then filter by it and see it on the bundle card.
                </div>

                <div className="d-flex flex-wrap gap-2 mb-3">
                    {form.categories.length === 0 && <span className="text-muted small">No categories yet. Add your first one below.</span>}
                    {form.categories.map((c) => (
                        <span key={c} className="lib-cat">
                            <i className="bi bi-tag"></i>
                            {c}
                            <button
                                type="button"
                                title={`Remove ${c}`}
                                aria-label={`Remove ${c}`}
                                onClick={() => setForm((f) => ({ ...f, categories: f.categories.filter((x) => x !== c) }))}
                            >
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </span>
                    ))}
                </div>

                <div className="d-flex gap-2" style={{ maxWidth: 420 }}>
                    <Form.Control
                        size="sm"
                        placeholder="Type a category name, e.g. Science"
                        value={newCategory}
                        maxLength={60}
                        onChange={(e) => setNewCategory(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                addCategory();
                            }
                        }}
                    />
                    <Button size="sm" variant="outline-primary" onClick={addCategory} disabled={!newCategory.trim()}>
                        <i className="bi bi-plus-lg me-1"></i>Add
                    </Button>
                </div>

                {removedCategories.length > 0 && (
                    <div className="small text-warning-emphasis mt-2">
                        <i className="bi bi-info-circle me-1"></i>
                        Removing {removedCategories.map((c) => `"${c}"`).join(", ")} will clear it from bundles that use it. The bundles stay in the library.
                    </div>
                )}
            </div>

            {/* ---------- Save bar ---------- */}
            <div className={`lib-savebar d-flex flex-wrap justify-content-between align-items-center gap-2 ${dirty ? "is-dirty" : ""}`}>
                <div className="small">
                    {errors.length > 0 ? (
                        <span className="text-danger"><i className="bi bi-exclamation-circle me-1"></i>Fix the highlighted fields to save.</span>
                    ) : dirty ? (
                        <span><i className="bi bi-pencil me-1"></i>You have unsaved changes.</span>
                    ) : (
                        <span className="text-muted"><i className="bi bi-check2-circle me-1"></i>All changes saved.</span>
                    )}
                </div>
                <div className="d-flex gap-2">
                    <Button size="sm" variant="outline-secondary" onClick={reset} disabled={!dirty || saving}>Discard</Button>
                    <Button size="sm" onClick={save} disabled={!dirty || saving || errors.length > 0}>
                        {saving ? <Spinner size="sm" /> : "Save settings"}
                    </Button>
                </div>
            </div>

            {/* Library OFF confirm */}
            <Modal show={confirmOff} onHide={() => setConfirmOff(false)} centered>
                <Modal.Header closeButton>
                    <Modal.Title className="fs-5">Turn the library off?</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <ul className="small mb-0 ps-3">
                        <li>The catalogue will be hidden and nobody can borrow new bundles.</li>
                        <li>Bundles teachers already borrowed keep working for their students.</li>
                        <li>Teachers without a subscription can't add new students.</li>
                    </ul>
                    <div className="small text-muted mt-2">This takes effect after you click Save settings.</div>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="outline-secondary" onClick={() => setConfirmOff(false)}>Keep it on</Button>
                    <Button
                        variant="danger"
                        onClick={() => {
                            setForm((f) => ({ ...f, enabled: false }));
                            setConfirmOff(false);
                        }}
                    >
                        Turn off
                    </Button>
                </Modal.Footer>
            </Modal>
        </div>
    );
};

// =====================================================================
// Add bundles modal (existing bundles -> library, no asset copy)
// =====================================================================
const AddBundlesModal = ({ show, categories, onClose, onAdded }) => {
    const [rows, setRows] = useState([]);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(0);
    const [search, setSearch] = useState("");
    const [debounced, setDebounced] = useState("");
    const [ownerType, setOwnerType] = useState("");
    const [selected, setSelected] = useState(new Set());
    const [category, setCategory] = useState("");
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => {
            setDebounced(search.trim());
            setPage(1);
        }, 400);
        return () => clearTimeout(t);
    }, [search]);

    useEffect(() => {
        if (!show) return;
        setLoading(true);
        API.get("/admin/library/candidates", { params: { page, limit: 10, search: debounced || undefined, ownerType: ownerType || undefined } })
            .then((res) => {
                setRows(res.data.data || []);
                setTotalPages(res.data.pagination?.totalPages || 0);
            })
            .catch((err) => toast.error(errMsg(err, "Failed to load bundles")))
            .finally(() => setLoading(false));
    }, [show, page, debounced, ownerType]);

    useEffect(() => {
        if (!show) {
            setSelected(new Set());
            setCategory("");
        }
    }, [show]);

    const toggle = (id) =>
        setSelected((prev) => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });

    const add = async () => {
        try {
            setSaving(true);
            const res = await API.post("/admin/library/items", { bundleIds: [...selected], category });
            toast.success(res.data.message || "Added");
            onAdded();
            onClose();
        } catch (err) {
            toast.error(errMsg(err, "Failed to add bundles"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal show={show} onHide={onClose} size="lg" centered scrollable>
            <Modal.Header closeButton>
                <Modal.Title className="fs-5">Add bundles to the library</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <div className="small text-muted mb-2">
                    Only Kridemy-owned or appropriately licensed bundles should be added. Bundles are linked, not copied.
                </div>
                <div className="d-flex flex-wrap gap-2 mb-3">
                    <Form.Control
                        size="sm"
                        style={{ maxWidth: 280 }}
                        placeholder="Search title or owner..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    <Form.Select size="sm" style={{ maxWidth: 200 }} value={ownerType} onChange={(e) => { setOwnerType(e.target.value); setPage(1); }}>
                        <option value="">All owners</option>
                        <option value="admin">Kridemy (admin) only</option>
                    </Form.Select>
                </div>

                {loading ? (
                    <div className="position-relative" style={{ minHeight: 160 }}><Loader /></div>
                ) : rows.length === 0 ? (
                    <div className="text-center text-muted py-4">No bundles found</div>
                ) : (
                    <Table size="sm" hover className="align-middle">
                        <tbody>
                            {rows.map((b) => (
                                <tr key={b._id} role="button" onClick={() => toggle(b._id)}>
                                    <td style={{ width: 30 }}>
                                        <Form.Check readOnly checked={selected.has(b._id)} />
                                    </td>
                                    <td style={{ width: 70 }}>
                                        <img src={b.thumbnail || PLACEHOLDER} alt="" className="rounded" style={{ width: 60, height: 42, objectFit: "cover" }} />
                                    </td>
                                    <td>
                                        <div className="fw-semibold">{b.title}</div>
                                        <div className="small text-muted">
                                            {b.owner} {b.ownerIsAdmin && <Badge bg="primary" className="ms-1">Kridemy</Badge>} · {b.comicsCount} comics · ${b.price} ·{" "}
                                            {b.status}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                )}
                <SimplePager page={page} totalPages={totalPages} onChange={setPage} />
            </Modal.Body>
            <Modal.Footer className="justify-content-between">
                <Form.Select size="sm" style={{ maxWidth: 220 }} value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="">No category</option>
                    {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </Form.Select>
                <div className="d-flex gap-2">
                    <Button variant="outline-secondary" onClick={onClose}>Cancel</Button>
                    <Button onClick={add} disabled={!selected.size || saving}>
                        {saving ? <Spinner size="sm" /> : `Add ${selected.size || ""} to library`}
                    </Button>
                </div>
            </Modal.Footer>
        </Modal>
    );
};

// =====================================================================
// Borrowers modal
// =====================================================================
const BorrowersModal = ({ item, onClose }) => {
    const [rows, setRows] = useState(null);

    useEffect(() => {
        if (!item) return;
        setRows(null);
        API.get(`/admin/library/items/${item._id}/borrowers`)
            .then((res) => setRows(res.data.data || []))
            .catch((err) => {
                toast.error(errMsg(err, "Failed to load borrowers"));
                setRows([]);
            });
    }, [item]);

    return (
        <Modal show={!!item} onHide={onClose} size="lg" centered scrollable>
            <Modal.Header closeButton>
                <Modal.Title className="fs-5">Teachers using "{item?.bundle?.title}"</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {!rows ? (
                    <div className="position-relative" style={{ minHeight: 160 }}><Loader /></div>
                ) : rows.length === 0 ? (
                    <div className="text-center text-muted py-4">Nobody has borrowed this bundle yet</div>
                ) : (
                    <Table size="sm" responsive className="align-middle">
                        <thead>
                            <tr><th>Teacher</th><th>Status</th><th>Plan</th><th>Borrowed</th><th>Returned</th></tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r._id}>
                                    <td>{r.teacher}<div className="small text-muted">{r.email}</div></td>
                                    <td><Badge bg={r.status === "active" ? "success" : "secondary"}>{r.status}</Badge></td>
                                    <td className="text-capitalize">{r.plan}</td>
                                    <td>{fmt(r.borrowedAt)}</td>
                                    <td>{r.returnedAt ? `${fmt(r.returnedAt)}${r.returnReason ? ` (${r.returnReason.replace("_", " ")})` : ""}` : "-"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                )}
            </Modal.Body>
        </Modal>
    );
};

// =====================================================================
// Page
// =====================================================================
const LibraryAdmin = () => {
    const [settings, setSettings] = useState(null);
    const [overview, setOverview] = useState(null);

    const [items, setItems] = useState([]);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(0);
    const [totalItems, setTotalItems] = useState(0);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState("");
    const [debounced, setDebounced] = useState("");
    const [filters, setFilters] = useState({ category: "", visibility: "", sort: "latest" });

    const [showAdd, setShowAdd] = useState(false);
    const [borrowersOf, setBorrowersOf] = useState(null);
    const [removeTarget, setRemoveTarget] = useState(null);
    const [removing, setRemoving] = useState(false);
    const [priceEdit, setPriceEdit] = useState(null);

    const requestIdRef = useRef(0);

    const loadMeta = useCallback(async () => {
        try {
            const [s, o] = await Promise.all([API.get("/admin/library/settings"), API.get("/admin/library/overview")]);
            setSettings(s.data.data);
            setOverview(o.data.data);
        } catch (err) {
            toast.error(errMsg(err, "Failed to load library settings"));
        }
    }, []);

    const loadItems = useCallback(async () => {
        const requestId = ++requestIdRef.current;
        try {
            setLoading(true);
            const params = { page, limit: 10, sort: filters.sort };
            if (debounced) params.search = debounced;
            if (filters.category) params.category = filters.category;
            if (filters.visibility) params.visibility = filters.visibility;
            const res = await API.get("/admin/library/items", { params });
            if (requestId !== requestIdRef.current) return;
            setItems(res.data.data || []);
            setTotalPages(res.data.pagination?.totalPages || 0);
            setTotalItems(res.data.pagination?.totalItems || 0);
        } catch (err) {
            if (requestId === requestIdRef.current) toast.error(errMsg(err, "Failed to load library items"));
        } finally {
            if (requestId === requestIdRef.current) setLoading(false);
        }
    }, [page, debounced, filters]);

    useEffect(() => {
        loadMeta();
    }, [loadMeta]);

    useEffect(() => {
        loadItems();
    }, [loadItems]);

    useEffect(() => {
        const t = setTimeout(() => {
            setDebounced(search.trim());
            setPage(1);
        }, 400);
        return () => clearTimeout(t);
    }, [search]);

    const refreshAll = () => {
        loadItems();
        loadMeta();
    };

    const updateItem = async (item, body, successMsg = "Updated") => {
        try {
            await API.put(`/admin/library/items/${item._id}`, body);
            toast.success(successMsg);
            refreshAll();
            return true;
        } catch (err) {
            toast.error(errMsg(err, "Failed to update"));
            return false;
        }
    };

    const confirmRemove = async (force) => {
        try {
            setRemoving(true);
            const res = await API.delete(`/admin/library/items/${removeTarget._id}`, { params: force ? { force: "true" } : {} });
            toast.success(res.data.message || "Removed");
            setRemoveTarget(null);
            refreshAll();
        } catch (err) {
            if (err?.response?.data?.code === "HAS_ACTIVE_BORROWERS") {
                setRemoveTarget((t) => ({ ...t, needsForce: true, message: err.response.data.message }));
            } else {
                toast.error(errMsg(err, "Failed to remove"));
            }
        } finally {
            setRemoving(false);
        }
    };

    const categories = settings?.categories || [];

    return (
        <div className="lib-page">
        <div className="container-xl py-4">
            {/* Hero */}
            <div className="lib-hero mb-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                    <div>
                        <div className="lib-chip-row mb-2">
                            <span className="lib-hero-chip"><i className="bi bi-shield-lock"></i>Admin</span>
                            {settings && (
                                <span className="lib-hero-chip">
                                    <i className={`bi ${settings.enabled ? "bi-broadcast" : "bi-pause-circle"}`}></i>
                                    Library {settings.enabled ? "ON" : "OFF"}
                                </span>
                            )}
                        </div>
                        <h3 className="fw-bold">Kridemy Library</h3>
                        <div className="lib-hero-sub mt-1">Choose which bundles teachers can borrow for free, and set the plan limits.</div>
                    </div>
                    <Button variant="light" size="lg" className="shadow-sm" onClick={() => setShowAdd(true)}>
                        <i className="bi bi-plus-lg me-1"></i>Add bundles
                    </Button>
                </div>
            </div>

            {/* Admin ke liye: poora flow 3 steps me */}
            <div className="row g-3 mb-4">
                {[
                    ["purple", "bi-plus-square", "1. Add bundles", "Pick existing approved bundles. They are linked, not copied, so no extra storage."],
                    ["blue", "bi-person-workspace", "2. Teachers borrow", "Every teacher is on the free plan automatically and can borrow within the limits you set."],
                    ["orange", "bi-phone", "3. Students learn", "Students of that teacher see the bundle in the app. When the teacher returns it, access stops but progress is kept."],
                ].map(([tone, icon, title, text]) => (
                    <div className="col-md-4" key={title}>
                        <div className={`lib-step lib-tone-${tone}`}>
                            <span className="lib-icon"><i className={`bi ${icon}`}></i></span>
                            <div>
                                <div className="lib-step-title">{title}</div>
                                <div className="lib-step-text">{text}</div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {/* Overview */}
            {overview && (
                <div className="row g-3 mb-4">
                    {[
                        ["purple", "bi-collection", "Library bundles", overview.visibleItems, `${overview.totalItems} total · ${overview.totalItems - overview.visibleItems} hidden`],
                        ["blue", "bi-journal-richtext", "Library comics", overview.totalLibraryComics, "Across all bundles"],
                        ["green", "bi-bookmark-check", "Active borrows", overview.activeBorrows, "Borrowed right now"],
                        ["orange", "bi-person-video3", "Teachers borrowing", overview.teachersBorrowing, "With 1+ active bundle"],
                        ["pink", "bi-gift", "Free users who borrowed", overview.freeUsersWhoBorrowed, "Free plan teachers"],
                        ["purple", "bi-gem", "Paid subscribers", overview.paidSubscribers ?? 0, "$4.99 / month plan"],
                        ["teal", "bi-arrow-repeat", "Borrows (all time)", overview.totalBorrowsAllTime, "Including returned"],
                    ].map(([tone, icon, label, value, sub]) => (
                        <div className="col-6 col-md-4 col-xl-3" key={label}>
                            <div className={`lib-stat lib-tone-${tone}`}>
                                <span className="lib-icon"><i className={`bi ${icon}`}></i></span>
                                <div className="min-w-0">
                                    <div className="lib-stat-label">{label}</div>
                                    <div className="lib-stat-value">{value}</div>
                                    <div className="lib-stat-sub text-truncate">{sub}</div>
                                </div>
                            </div>
                        </div>
                    ))}
                    {overview.mostBorrowed?.length > 0 && (
                        <div className="col-12">
                            <div className="lib-panel px-3 py-2 lib-chip-row small">
                                <span className="fw-semibold me-1"><i className="bi bi-fire text-danger me-1"></i>Most borrowed now:</span>
                                {overview.mostBorrowed.map((b) => (
                                    <span key={b.bundleId} className="lib-chip">
                                        {b.title} <span className="opacity-75">· {b.activeBorrowers} teacher{b.activeBorrowers === 1 ? "" : "s"}</span>
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            <Tabs defaultActiveKey="items" className="lib-tabs mb-3">
                <Tab eventKey="items" title={`Library bundles (${totalItems})`}>
                    <div className="d-flex flex-wrap gap-2 mb-3">
                        <Form.Control size="sm" style={{ maxWidth: 260 }} placeholder="Search bundle..." value={search} onChange={(e) => setSearch(e.target.value)} />
                        <Form.Select size="sm" style={{ maxWidth: 180 }} value={filters.category} onChange={(e) => { setFilters((f) => ({ ...f, category: e.target.value })); setPage(1); }}>
                            <option value="">All categories</option>
                            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                        </Form.Select>
                        <Form.Select size="sm" style={{ maxWidth: 160 }} value={filters.visibility} onChange={(e) => { setFilters((f) => ({ ...f, visibility: e.target.value })); setPage(1); }}>
                            <option value="">All</option>
                            <option value="visible">Visible</option>
                            <option value="hidden">Hidden</option>
                        </Form.Select>
                        <Form.Select size="sm" style={{ maxWidth: 200 }} value={filters.sort} onChange={(e) => { setFilters((f) => ({ ...f, sort: e.target.value })); setPage(1); }}>
                            <option value="latest">Recently added</option>
                            <option value="popular">Most borrowed</option>
                            <option value="least">Least used</option>
                            <option value="order">Pinned first</option>
                        </Form.Select>
                    </div>

                    <div className="lib-panel overflow-hidden">
                        {loading ? (
                            <div className="position-relative" style={{ minHeight: 220 }}><Loader /></div>
                        ) : items.length === 0 ? (
                            <div className="text-center text-muted py-5">No library bundles. Click "Add bundles" to start.</div>
                        ) : (
                            <Table responsive hover className="lib-table align-middle small">
                                <thead>
                                    <tr>
                                        <th>Bundle</th>
                                        <th>Category</th>
                                        <th className="text-center">Visible</th>
                                        <th className="text-center" title="Pinned bundles show at the top of the teacher catalogue">Pin to top</th>
                                        <th className="text-center">Borrowing now</th>
                                        <th className="text-center">Total borrows</th>
                                        <th className="text-center">Last 30 days</th>
                                        <th className="text-end">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map((item) => (
                                        <tr key={item._id}>
                                            <td style={{ minWidth: 240 }}>
                                                <div className="d-flex align-items-center gap-2">
                                                    <img src={item.bundle?.thumbnail || PLACEHOLDER} alt="" className="rounded" style={{ width: 60, height: 42, objectFit: "cover" }} />
                                                    <div>
                                                        <div className="fw-semibold">{item.bundle?.title || "Deleted bundle"}</div>
                                                        <div className="text-muted">
                                                            {item.bundle?.owner} · {item.bundle?.comicsCount} comics · ${item.bundle?.price}
                                                            {item.usageTag === "popular" && <Badge bg="success" className="ms-1">Popular</Badge>}
                                                            {item.usageTag === "underutilized" && <Badge bg="warning" text="dark" className="ms-1">Underused</Badge>}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td style={{ minWidth: 140 }}>
                                                <Form.Select
                                                    size="sm"
                                                    value={item.category}
                                                    onChange={(e) => updateItem(item, { category: e.target.value }, "Category updated")}
                                                >
                                                    <option value="">None</option>
                                                    {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                                                </Form.Select>
                                            </td>
                                            <td className="text-center">
                                                <Form.Check
                                                    type="switch"
                                                    checked={item.isVisible}
                                                    onChange={(e) => updateItem(item, { isVisible: e.target.checked }, e.target.checked ? "Now visible" : "Hidden from catalogue")}
                                                />
                                            </td>
                                            <td className="text-center">
                                                {/* ⭐ Pin: sortOrder 1 = catalogue me upar, 0 = normal */}
                                                <Button
                                                    size="sm"
                                                    variant="link"
                                                    className="p-0 fs-5 text-decoration-none"
                                                    title={item.sortOrder > 0 ? "Pinned to top. Click to unpin" : "Pin to top of the teacher catalogue"}
                                                    aria-label={item.sortOrder > 0 ? "Unpin" : "Pin to top"}
                                                    onClick={() =>
                                                        updateItem(
                                                            item,
                                                            { sortOrder: item.sortOrder > 0 ? 0 : 1 },
                                                            item.sortOrder > 0 ? "Unpinned" : "Pinned to top"
                                                        )
                                                    }
                                                >
                                                    <i
                                                        className={`bi ${item.sortOrder > 0 ? "bi-star-fill" : "bi-star"}`}
                                                        style={{ color: item.sortOrder > 0 ? "#f59e0b" : "#9ca3af" }}
                                                    ></i>
                                                </Button>
                                            </td>
                                            <td className="text-center"><span className="lib-num">{item.stats.activeBorrowers}</span></td>
                                            <td className="text-center"><span className="lib-num">{item.stats.totalBorrows}</span></td>
                                            <td className="text-center text-muted">
                                                {item.stats.views30d} views · {item.stats.quizAttempts30d} quizzes
                                                <div>{item.stats.engagedUsers30d} users</div>
                                            </td>
                                            <td className="text-end" style={{ minWidth: 220 }}>
                                                <div className="d-inline-flex flex-wrap gap-1 justify-content-end">
                                                    <Button size="sm" variant="outline-secondary" onClick={() => setBorrowersOf(item)}>Teachers</Button>
                                                    {item.bundle?.ownerIsAdmin && (
                                                        <Button size="sm" variant="outline-primary" onClick={() => setPriceEdit({ item, price: item.bundle.price })}>Price</Button>
                                                    )}
                                                    <Button size="sm" variant="outline-danger" onClick={() => setRemoveTarget(item)}>Remove</Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        )}
                    </div>
                    <SimplePager page={page} totalPages={totalPages} onChange={setPage} />
                </Tab>

                <Tab eventKey="settings" title="Plan limits & categories">
                    <SettingsPanel
                        settings={settings}
                        onRetry={loadMeta}
                        onSaved={(s) => {
                            setSettings(s);
                            loadItems();
                        }}
                    />
                </Tab>
            </Tabs>

            <AddBundlesModal show={showAdd} categories={categories} onClose={() => setShowAdd(false)} onAdded={refreshAll} />
            <BorrowersModal item={borrowersOf} onClose={() => setBorrowersOf(null)} />

            {/* Remove confirm */}
            <Modal show={!!removeTarget} onHide={() => !removing && setRemoveTarget(null)} centered>
                <Modal.Header closeButton>
                    <Modal.Title className="fs-5">Remove from library?</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {removeTarget?.needsForce ? (
                        <div className="alert alert-warning mb-0">{removeTarget.message}</div>
                    ) : (
                        <>
                            <p className="mb-2">"{removeTarget?.bundle?.title}" will no longer be in the library.</p>
                            <p className="small text-muted mb-0">
                                The bundle itself, its comics and student records are not deleted. To stop new borrows but keep current
                                teachers, switch it to hidden instead.
                            </p>
                        </>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="outline-secondary" onClick={() => setRemoveTarget(null)} disabled={removing}>Cancel</Button>
                    {removeTarget?.needsForce && (
                        <Button variant="outline-primary" disabled={removing} onClick={async () => {
                            const ok = await updateItem(removeTarget, { isVisible: false }, "Hidden from catalogue");
                            if (ok) setRemoveTarget(null);
                        }}>
                            Hide instead
                        </Button>
                    )}
                    <Button variant="danger" disabled={removing} onClick={() => confirmRemove(!!removeTarget?.needsForce)}>
                        {removing ? <Spinner size="sm" /> : removeTarget?.needsForce ? "Remove & return from teachers" : "Remove"}
                    </Button>
                </Modal.Footer>
            </Modal>

            {/* Price (sirf Kridemy-owned bundle) */}
            <Modal show={!!priceEdit} onHide={() => setPriceEdit(null)} centered size="sm">
                <Modal.Header closeButton>
                    <Modal.Title className="fs-6">Permanent purchase price</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form.Control
                        type="number"
                        min="0.5"
                        step="0.01"
                        value={priceEdit?.price ?? ""}
                        onChange={(e) => setPriceEdit((p) => ({ ...p, price: e.target.value }))}
                    />
                    <div className="small text-muted mt-2">Also the marketplace price of this Kridemy bundle.</div>
                </Modal.Body>
                <Modal.Footer>
                    <Button
                        size="sm"
                        onClick={async () => {
                            const ok = await updateItem(priceEdit.item, { price: Number(priceEdit.price) }, "Price updated");
                            if (ok) setPriceEdit(null);
                        }}
                    >
                        Save
                    </Button>
                </Modal.Footer>
            </Modal>
        </div>
        </div>
    );
};

export default LibraryAdmin;
