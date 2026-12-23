import React, { useEffect, useState } from "react";
import { Button, Modal, Form } from "react-bootstrap";
import DataTable from "react-data-table-component";
import dataTableCustomStyles from "../../assets/styles/dataTableCustomStyles";
import { NoDataComponent } from "../../components/NoDataComponent";
import { Loader } from "../../lib/loader";
import API from "../../API";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";
import { useNavigate, useLocation } from "react-router-dom";
import { trackClick } from "../../utility/analytics";
import "../Library/library.scss";
import "./InstituteDashboard.scss";

const InstituteDashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();

  // Back: app ke andar se aaye to pichhla page, link seedha khola ho to My Account
  const goBack = () => {
    trackClick("dashboard_back_click");
    if (location.key !== "default") navigate(-1);
    else navigate("/my-account");
  };

  const [subscription, setSubscription] = useState(null);
  const [subLoading, setSubLoading] = useState(true);
  const [showAddByUsernameModal, setShowAddByUsernameModal] = useState(false);
  const [studentUsername, setStudentUsername] = useState("");

  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newStudent, setNewStudent] = useState({
    School: "",
    Year: "",
    Class: "",
    Section: "",
    RollNo: "",
    Country: "",
  });

  // Filters
  const [schools, setSchools] = useState([]);
  const [selectedSchool, setSelectedSchool] = useState("All");
  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState("All");
  const [countries, setCountries] = useState([]);
  const [selectedCountry, setSelectedCountry] = useState("All");

  // Import States
  const [showImportModal, setShowImportModal] = useState(false);
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  // Remove States (replacing delete)
  const [showRemoveModal, setShowRemoveModal] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null); // 'all' or studentId
  const [removing, setRemoving] = useState(false);
  const [removeType, setRemoveType] = useState('single'); // 'single' or 'all'

  useEffect(() => {
    const fetchSubscription = async () => {
      try {
        const { data } = await API.get("/subscription/me");

        // Subscription nahi hai -> Kridemy Library ka free plan (har teacher ko automatic)
        // students ki limit wahan se (default 20). Library band ho to pehle jaisa lock.
        if (!data?.hasSubscription) {
          try {
            const { data: lib } = await API.get("/library/me");
            if (lib?.data?.enabled && lib.data.students?.limit) {
              setSubscription({
                ...data,
                hasSubscription: true,
                planType: lib.data.usage?.plan === "paid" ? "library_paid" : "library_free",
                isLibraryFree: true, // library plan (free ya paid) se students
                libraryPlan: lib.data.usage?.plan || "free",
                studentsLimit: lib.data.students.limit,
              });
              return;
            }
          } catch {
            // library API na mile to purana behaviour
          }
        }

        setSubscription(data);
      } catch {
        setSubscription(null);
      } finally {
        setSubLoading(false);
      }
    };

    fetchSubscription();
  }, []);

  // Get all students
  const fetchStudents = async () => {
    try {
      setLoading(true);
      const { data } = await API.get("/user/get-students");

      if (!data.error) {
        setStudents(data.data);

        // Unique Schools
        const uniqueSchools = [...new Set(data.data.map((s) => s.classInfo?.school).filter(Boolean))];
        setSchools(uniqueSchools);

        // Unique Countries
        const uniqueCountries = [...new Set(data.data.map((s) => s.classInfo?.country).filter(Boolean))];
        setCountries(uniqueCountries);

        // Unique Classes
        const uniqueClasses = [
          ...new Set(
            data.data
              .map(
                (s) =>
                  `${s.classInfo?.school}-${s.classInfo?.year}-${s.classInfo?.class}-${s.classInfo?.section}`
              )
              .filter(Boolean)
          ),
        ];
        setClasses(uniqueClasses);
      }
    } catch (err) {
      toast.error("Error loading students");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  // Upload Excel
  const handleUpload = async () => {
    trackClick("dashboard_import_submit_click", { class_filter: selectedClass });
    if (!file) return toast.warning("Please select an Excel file first.");

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await API.post("/user/bulk-register", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (res.data.error) {
        toast.error(res.data.message);
      } else {
        // Show detailed message about new vs linked students
        const message = res.data.message;
        const newCount = res.data.createdStudents || 0;
        const linkedCount = res.data.linkedExistingStudents || 0;

        toast.success(
          `${message}. ${newCount} new, ${linkedCount} linked from existing.`
        );

        setShowImportModal(false);
        setFile(null);
        fetchStudents();
      }
    } catch {
      toast.error("Upload failed");
    } finally {
      setUploading(false);
    }
  };

  // Reset Password
  const handleResetPassword = async (studentId) => {
    trackClick("dashboard_reset_password_click");
    if (!window.confirm("Reset this student's password?")) return;

    try {
      const res = await API.post("/user/reset-student-password", { studentId });
      if (!res.data.error) {
        toast.success(`Password reset successful! New password: ${res.data.newPassword}`);
        // Update the specific student's password in UI
        setStudents(prev => prev.map(s =>
          s._id === studentId
            ? { ...s, plain_password: res.data.newPassword }
            : s
        ));
      }
    } catch {
      toast.error("Error resetting password");
    }
  };

  // Remove student(s) - UPDATED: using remove APIs
  const handleRemoveConfirm = async () => {
    if (!removeTarget) return;
    trackClick("dashboard_remove_confirm_click", { remove_type: removeType, class_filter: selectedClass });
    setRemoving(true);

    try {
      if (removeTarget === "all") {
        // Remove all students from this teacher's classroom
        const res = await API.post("/user/removeAllStudents", {
          filter: selectedClass === "All" ? undefined : selectedClass,
        });

        if (!res.data.error) {
          toast.success(res.data.message);

          // 🧹 Optimistic remove from UI
          setStudents((prev) =>
            selectedClass === "All"
              ? []
              : prev.filter((s) => {
                const key = `${s.classInfo?.school}-${s.classInfo?.year}-${s.classInfo?.class}-${s.classInfo?.section}`;
                return key !== selectedClass;
              })
          );

          // 🧠 Reset filter if class no longer exists
          if (selectedClass !== "All") setSelectedClass("All");
        } else {
          toast.error(res.data.message);
        }
      } else {
        // Remove single student from this teacher's classroom
        const res = await API.post("/user/removeStudent", {
          studentId: removeTarget,
        });

        if (!res.data.error) {
          toast.success("Student removed from your classroom");

          // 🧹 Optimistically remove from UI
          setStudents((prev) => prev.filter((s) => s._id !== removeTarget));
        } else {
          toast.error(res.data.message);
        }
      }

      // Background re-fetch to sync (optional, but safe)
      setTimeout(fetchStudents, 500);

    } catch (e) {
      toast.error(e.response?.data?.message || "Error removing student(s)");
    } finally {
      setRemoving(false);
      setShowRemoveModal(false);
      setRemoveTarget(null);
    }
  };

  // addSingleStudent
  const handleAddStudent = async () => {
    trackClick("dashboard_add_student_submit_click");
    // Validate all fields
    const requiredFields = ['School', 'Year', 'Class', 'Section', 'RollNo'];
    const missingField = requiredFields.find(field => !newStudent[field]?.trim());

    if (missingField) {
      return toast.error(`${missingField} is required`);
    }

    try {
      const res = await API.post("/user/add-student", newStudent);

      if (res.data.error) {
        toast.error(res.data.message);
      } else {
        toast.success(res.data.message || "Student Added Successfully!");
        setShowAddModal(false);
        fetchStudents();
        setNewStudent({
          School: "",
          Year: "",
          Class: "",
          Section: "",
          RollNo: "",
          Country: "",
        });
      }
    } catch (e) {
      toast.error(e.response?.data?.message || "Error adding student");
    }
  };

  const handleAddStudentByUsername = async () => {
    trackClick("dashboard_add_by_username_submit_click");
    if (!studentUsername.trim()) {
      return toast.warning("Please enter student username");
    }

    try {
      const res = await API.post("/user/add-student-by-username", {
        username: studentUsername,
      });

      if (res.data.error) {
        toast.error(res.data.message);
      } else {
        toast.success("Student added to your classroom!");
        setShowAddByUsernameModal(false);
        setStudentUsername("");
        fetchStudents();
      }
    } catch (e) {
      toast.error(e.response?.data?.message || "Error adding student");
    }
  };

  // Filter Logic
  const filteredStudents = students.filter((s) => {
    const term = search.toLowerCase();

    const matchSearch =
      s.username?.toLowerCase().includes(term) ||
      s.classInfo?.class?.toLowerCase().includes(term) ||
      s.classInfo?.section?.toLowerCase().includes(term) ||
      s.classInfo?.school?.toLowerCase().includes(term);

    const classKey = `${s.classInfo?.school}-${s.classInfo?.year}-${s.classInfo?.class}-${s.classInfo?.section}`;
    const matchClass = selectedClass === "All" || classKey === selectedClass;

    const matchSchool = selectedSchool === "All" || s.classInfo?.school === selectedSchool;

    const matchCountry =
      selectedCountry === "All" || s.classInfo?.country === selectedCountry;

    return matchSearch && matchClass && matchSchool && matchCountry;
  });

  // Excel Download
  const handleDownloadExcel = () => {
    trackClick("dashboard_download_click", { class_filter: selectedClass, total_students: students.length });
    if (!filteredStudents.length) return toast.warning("No students to download!");

    const exportData = filteredStudents.map((s, i) => ({
      "#": i + 1,
      Username: s.username,
      Password: s.plain_password || "********",
      School: s.classInfo?.school || "-",
      Year: s.classInfo?.year || "-",
      Class: s.classInfo?.class || "-",
      Section: s.classInfo?.section || "-",
      RollNo: s.classInfo?.rollNo || "-",
      Country: s.classInfo?.country || "-",
      Created_At: new Date(s.createdAt).toLocaleDateString("en-IN"),
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Students");

    const filename =
      selectedSchool !== "All"
        ? `${selectedSchool}_Students.xlsx`
        : selectedClass !== "All"
          ? `${selectedClass.replaceAll("-", "_")}_Students.xlsx`
          : selectedCountry !== "All"
            ? `${selectedCountry}_Students.xlsx`
            : "All_Students.xlsx";

    XLSX.writeFile(workbook, filename);
  };

  // Library theme ke hisaab se table (header lavender, rows thode khule)
  const tableStyles = {
    ...dataTableCustomStyles,
    table: { style: { backgroundColor: "transparent" } },
    headRow: { style: { minHeight: "46px", borderBottomColor: "#ECE8F7" } },
    headCells: {
      style: {
        ...dataTableCustomStyles.headCells.style,
        backgroundColor: "#FAF8FF",
        color: "#1A1A2E",
        letterSpacing: "0.02em",
      },
    },
    rows: {
      style: { fontSize: "14px", minHeight: "56px" },
      highlightOnHoverStyle: { backgroundColor: "#FCFBFF", outline: "none" },
    },
    pagination: { style: { borderTopColor: "#ECE8F7" } },
  };

  const columns = [
    { name: "#", selector: (row, index) => (currentPage - 1) * perPage + index + 1, width: "60px" },
    {
      name: "Username",
      selector: (row) => row.username,
      sortable: true,
      minWidth: "170px",
      cell: (row) => <span className="fw-semibold text-dark">{row.username}</span>,
    },
    {
      name: "Password",
      selector: (row) => row.plain_password || "••••••••",
      sortable: true,
      cell: (row) => <code className="sd-pass">{row.plain_password || "••••••••"}</code>,
    },
    { name: "School", selector: (row) => row.classInfo?.school || "-", sortable: true },
    { name: "Year", selector: (row) => row.classInfo?.year || "-", sortable: true },
    { name: "Class", selector: (row) => row.classInfo?.class || "-", sortable: true },
    {
      name: "Section",
      selector: (row) => row.classInfo?.section || "-",
      cell: (row) => row.classInfo?.section ? <span className="sd-section">{row.classInfo.section}</span> : "-",
    },
    {
      name: "Roll No",
      selector: (row) => row.classInfo?.rollNo || "-",
      width: "100px"
    },
    {
      name: "Country",
      selector: (row) => row.classInfo?.country || "-",
      sortable: true,
      cell: (row) => row.classInfo?.country ? <span className="sd-country">{row.classInfo.country}</span> : "-",
    },
    {
      name: "Actions",
      minWidth: "150px",
      cell: (row) => (
        <div className="d-flex gap-2">
          <button
            type="button"
            className="sd-action sd-action-blue"
            onClick={() => {
              trackClick("dashboard_view_learning_activity_click");
              navigate(`/activity/${row._id}`);
            }}
            title="View learning activity"
            aria-label="View learning activity"
          >
            <i className="bi bi-graph-up-arrow"></i>
          </button>

          <button
            type="button"
            className="sd-action sd-action-orange"
            onClick={() => handleResetPassword(row._id)}
            title="Reset password"
            aria-label="Reset password"
          >
            <i className="bi bi-key"></i>
          </button>

          <button
            type="button"
            className="sd-action sd-action-red"
            onClick={() => {
              trackClick("dashboard_remove_user_click");
              setRemoveTarget(row._id);
              setRemoveType('single');
              setShowRemoveModal(true);
            }}
            title="Remove from my classroom"
            aria-label="Remove from my classroom"
          >
            <i className="bi bi-person-x"></i>
          </button>
        </div>
      ),
    },
  ];

  if (subLoading) return <Loader />;

  if (!subscription?.hasSubscription || subscription.planType === "FREE") {
    return (
      <div className="lib-page">
        <div className="container py-5">
          <div className="lib-panel p-4 p-md-5 text-center mx-auto" style={{ maxWidth: 560 }}>
            <span className="lib-icon mx-auto mb-3" style={{ background: "rgba(106,17,203,0.1)", color: "#6A11CB" }}>
              <i className="bi bi-lock"></i>
            </span>
            <h4 className="fw-bold mb-2">Class Dashboard is locked</h4>
            <p className="text-muted mb-4">
              You need an active Dashboard or Bundle subscription to manage students.
            </p>
            <Button onClick={() => navigate("/subscriptions-plan")}>Upgrade Plan</Button>
          </div>
        </div>
      </div>
    );
  }

  const studentsUsed = students.length;
  const studentsLimit = subscription.studentsLimit || 0;

  const isUnlimited = subscription.planType === "UNLIMITED";

  const isStudentLimitReached =
    !isUnlimited &&
    studentsLimit > 0 &&
    studentsUsed >= studentsLimit;

  // Limit wala card: kitna bhara hai
  const hasLimit = !isUnlimited && studentsLimit > 0;
  const usedPercent = hasLimit ? Math.min(100, Math.round((studentsUsed / studentsLimit) * 100)) : 0;

  const planLabel = subscription.isLibraryFree
    ? (subscription.libraryPlan === "paid" ? "Paid Library plan" : "Free Library plan")
    : isUnlimited || subscription.isUnlimited
      ? "Unlimited access"
      : `${String(subscription.planType || "").replace(/^\w/, (c) => c.toUpperCase())} plan`;

  const visibleClasses = classes.filter(
    (cls) => selectedSchool === "All" || cls.startsWith(selectedSchool)
  );

  const hasFilters = search || selectedSchool !== "All" || selectedClass !== "All" || selectedCountry !== "All";

  return (
    <div className="lib-page student-list-page">
      {loading && <Loader />}
      <div className="container-xl py-4">
        {/* ---------- Back + breadcrumb ---------- */}
        <div className="d-flex align-items-center gap-2 mb-3">
          <Button variant="light" size="sm" className="border shadow-sm" onClick={goBack}>
            <i className="bi bi-arrow-left me-1"></i>Back
          </Button>
          <nav aria-label="breadcrumb" className="small">
            <ol className="breadcrumb mb-0">
              <li className="breadcrumb-item">
                <a href="/my-account" onClick={(e) => { e.preventDefault(); navigate("/my-account"); }}>My Account</a>
              </li>
              <li className="breadcrumb-item active" aria-current="page">Class Dashboard</li>
            </ol>
          </nav>
        </div>

        {/* ---------- Hero ---------- */}
        <div className="lib-hero mb-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
            <div>
              <div className="lib-chip-row mb-2">
                <span
                  className="lib-hero-chip"
                  role={subscription.isLibraryFree ? "button" : undefined}
                  onClick={subscription.isLibraryFree ? () => navigate("/my-library") : undefined}
                >
                  <i className={`bi ${subscription.isLibraryFree ? "bi-book" : "bi-stars"}`}></i>
                  {planLabel}
                </span>
                <span className="lib-hero-chip">
                  <i className="bi bi-people"></i>
                  {studentsUsed}{hasLimit ? ` / ${studentsLimit}` : ""} students
                </span>
              </div>
              <h3 className="fw-bold">My Students</h3>
              <div className="lib-hero-sub mt-1">
                Manage your classroom, see each student's learning activity and share login details.
              </div>
            </div>
            <div className="d-flex flex-wrap gap-2">
              <Button
                variant="light"
                onClick={() => {
                  trackClick("dashboard_add_by_username_click");
                  setShowAddByUsernameModal(true);
                }}
                title="Add existing student by username"
              >
                <i className="bi bi-person-plus me-1"></i>Add by Username
              </Button>
              <Button variant="outline-light" onClick={handleDownloadExcel} title="Download filtered students">
                <i className="bi bi-download me-1"></i>Download
              </Button>
            </div>
          </div>
        </div>

        {/* ---------- Stats ---------- */}
        <div className="row g-3 mb-3">
          <div className="col-6 col-lg-3">
            <div className={`lib-stat lib-tone-${isStudentLimitReached ? "pink" : "green"}`}>
              <span className="lib-icon"><i className="bi bi-mortarboard"></i></span>
              <div className="flex-grow-1 min-w-0">
                <div className="lib-stat-label">Students</div>
                <div className="lib-stat-value">
                  {studentsUsed}
                  {hasLimit && <span className="fs-6 text-muted fw-semibold"> / {studentsLimit}</span>}
                </div>
                {hasLimit ? (
                  <div className="progress mt-1" style={{ height: 6 }} role="progressbar" aria-valuenow={usedPercent} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className={`progress-bar ${isStudentLimitReached ? "bg-danger" : "bg-success"}`}
                      style={{ width: `${usedPercent}%` }}
                    ></div>
                  </div>
                ) : (
                  <div className="lib-stat-sub">No limit</div>
                )}
              </div>
            </div>
          </div>
          {[
            ["purple", "bi-building", "Schools", schools.length],
            ["blue", "bi-easel", "Classes", classes.length],
            ["orange", "bi-globe2", "Countries", countries.length],
          ].map(([tone, icon, label, value]) => (
            <div className="col-6 col-lg-3" key={label}>
              <div className={`lib-stat lib-tone-${tone}`}>
                <span className="lib-icon"><i className={`bi ${icon}`}></i></span>
                <div>
                  <div className="lib-stat-label">{label}</div>
                  <div className="lib-stat-value">{value}</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {isStudentLimitReached && (
          <div className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2">
            <span>
              <i className="bi bi-exclamation-triangle me-1"></i>
              You've reached your limit of {studentsLimit} students. Remove a student or upgrade to add more.
            </span>
            <Button size="sm" variant="warning" onClick={() => navigate("/subscriptions-plan")}>See plans</Button>
          </div>
        )}

        {/* ---------- Table panel ---------- */}
        <div className="lib-panel p-3 p-md-4">
          {/* Toolbar */}
          <div className="row g-2 align-items-center mb-3">
            <div className="col-12 col-lg-4">
              <div className="input-group">
                <span className="input-group-text bg-white"><i className="bi bi-search text-muted"></i></span>
                <Form.Control
                  type="text"
                  placeholder="Search username, school, class or section..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="col-6 col-md-4 col-lg-2">
              <Form.Select
                value={selectedSchool}
                onChange={(e) => {
                  setSelectedSchool(e.target.value);
                  setSelectedClass("All");
                }}
              >
                <option value="All">All Schools</option>
                {schools.map((s, i) => (
                  <option key={i} value={s}>{s}</option>
                ))}
              </Form.Select>
            </div>
            <div className="col-6 col-md-4 col-lg-2">
              {/* Class Filter - Auto filtered by School */}
              <Form.Select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)}>
                <option value="All">All Classes</option>
                {visibleClasses.map((cls, i) => (
                  <option key={i} value={cls}>{cls.replaceAll("-", " ")}</option>
                ))}
              </Form.Select>
            </div>
            <div className="col-6 col-md-4 col-lg-2">
              <Form.Select value={selectedCountry} onChange={(e) => setSelectedCountry(e.target.value)}>
                <option value="All">All Countries</option>
                {countries.map((c, i) => (
                  <option key={i} value={c}>{c}</option>
                ))}
              </Form.Select>
            </div>
            <div className="col-6 col-lg-2 text-lg-end">
              <Button
                variant="outline-danger"
                className="w-100"
                onClick={() => {
                  trackClick("dashboard_remove_all_click", { class_filter: selectedClass, total_students: students.length });
                  setRemoveTarget("all");
                  setRemoveType('all');
                  setShowRemoveModal(true);
                }}
                disabled={students.length === 0}
                title="Remove all students from my classroom"
              >
                <i className="bi bi-person-x me-1"></i>Remove All
              </Button>
            </div>
          </div>

          {hasFilters && (
            <div className="d-flex align-items-center gap-2 mb-2 small text-muted">
              <i className="bi bi-funnel"></i>
              Filters applied
              <Button
                size="sm"
                variant="link"
                className="p-0 text-decoration-none"
                onClick={() => {
                  setSearch("");
                  setSelectedSchool("All");
                  setSelectedClass("All");
                  setSelectedCountry("All");
                }}
              >
                Clear
              </Button>
            </div>
          )}

          {/* Table */}
          <div className="sd-table">
            <DataTable
              columns={columns}
              data={filteredStudents}
              customStyles={tableStyles}
              pagination
              responsive
              highlightOnHover
              noDataComponent={<NoDataComponent />}
              onChangePage={(page) => setCurrentPage(page)}
              onChangeRowsPerPage={(rows) => setPerPage(rows)}
              paginationPerPage={perPage}
              paginationRowsPerPageOptions={[10, 20, 50, 100]}
            />
          </div>

          <div className="text-muted small mt-2">
            Showing <strong>{filteredStudents.length}</strong> of {students.length} students
          </div>
        </div>
      </div>

      {/* Import Modal */}
      <Modal show={showImportModal} onHide={() => setShowImportModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title>📥 Import Students</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form.Label>Select Excel File</Form.Label>
          <Form.Control
            type="file"
            accept=".xlsx,.xls"
            onChange={(e) => setFile(e.target.files[0])}
          />
          <small className="text-muted d-block mt-2">
            Required columns: <b>School, Year, Class, Section, Roll No., Country</b>
          </small>
          <small className="text-muted d-block">
            Note: Existing students will be linked to your classroom automatically.
          </small>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowImportModal(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={uploading || !file} onClick={handleUpload}>
            {uploading ? "Uploading..." : "Upload"}
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Add Single Student Modal */}
      <Modal show={showAddModal} centered onHide={() => setShowAddModal(false)}>
        <Modal.Header closeButton>
          <Modal.Title>➕ Add New Student</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form.Group className="mb-2">
            <Form.Label>School <span className="text-danger">*</span></Form.Label>
            <Form.Control
              value={newStudent.School}
              placeholder="Enter school name e.g. ABC"
              required
              onChange={(e) =>
                setNewStudent({ ...newStudent, School: e.target.value })
              }
            />
          </Form.Group>

          <Form.Group className="mb-2">
            <Form.Label>Year <span className="text-danger">*</span></Form.Label>
            <Form.Control
              value={newStudent.Year}
              placeholder="Enter Year (e.g. 2024)"
              required
              onChange={(e) =>
                setNewStudent({ ...newStudent, Year: e.target.value })
              }
            />
          </Form.Group>

          <Form.Group className="mb-2">
            <Form.Label>Class <span className="text-danger">*</span></Form.Label>
            <Form.Control
              value={newStudent.Class}
              placeholder="Enter Class (e.g. 10)"
              required
              onChange={(e) =>
                setNewStudent({ ...newStudent, Class: e.target.value })
              }
            />
          </Form.Group>

          <Form.Group className="mb-2">
            <Form.Label>Section <span className="text-danger">*</span></Form.Label>
            <Form.Control
              value={newStudent.Section}
              placeholder="Enter Section (e.g. A)"
              required
              onChange={(e) =>
                setNewStudent({ ...newStudent, Section: e.target.value })
              }
            />
          </Form.Group>

          <Form.Group className="mb-2">
            <Form.Label>Roll No <span className="text-danger">*</span></Form.Label>
            <Form.Control
              value={newStudent.RollNo}
              placeholder="Enter Roll number"
              required
              onChange={(e) =>
                setNewStudent({ ...newStudent, RollNo: e.target.value })
              }
            />
          </Form.Group>

          <Form.Group className="mb-2">
            <Form.Label>Country</Form.Label>
            <Form.Control
              value={newStudent.Country}
              placeholder="Enter Country (default: IN)"
              onChange={(e) =>
                setNewStudent({ ...newStudent, Country: e.target.value })
              }
            />
          </Form.Group>
        </Modal.Body>

        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowAddModal(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleAddStudent}>
            Add Student
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Add by Username Modal */}
      <Modal
        show={showAddByUsernameModal}
        centered
        onHide={() => setShowAddByUsernameModal(false)}
      >
        <Modal.Header closeButton>
          <Modal.Title>🔎 Add Student by Username</Modal.Title>
        </Modal.Header>

        <Modal.Body>
          <Form.Group>
            <Form.Label>Student Username</Form.Label>
            <Form.Control
              placeholder="Enter student username"
              value={studentUsername}
              onChange={(e) => setStudentUsername(e.target.value)}
            />
            <small className="text-muted d-block mt-2">
              Enter an existing student's username to add them to your classroom.
              The student will then appear in your students list.
            </small>
          </Form.Group>
        </Modal.Body>

        <Modal.Footer>
          <Button
            variant="secondary"
            onClick={() => setShowAddByUsernameModal(false)}
          >
            Cancel
          </Button>

          <Button variant="primary" onClick={handleAddStudentByUsername}>
            Add to My Classroom
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Remove Confirmation Modal - UPDATED */}
      <Modal show={showRemoveModal} centered onHide={() => setShowRemoveModal(false)}>
        <Modal.Body>
          <div className="content-wrapper text-center">
            <div
              className="icon-cover d-flex align-items-center justify-content-center bg-warning bg-opacity-10 rounded-circle mx-auto mb-3"
              style={{ height: "50px", width: "50px" }}
            >
              <i className="bi bi-person-x fs-4 text-warning"></i>
            </div>
            <div className="fs-18 fw-semibold lh-sm">
              {removeTarget === "all" ? (
                selectedClass === "All" ? (
                  "Remove ALL students from your classroom?"
                ) : (
                  `Remove all students from ${selectedClass.replaceAll("-", " ")}?`
                )
              ) : (
                "Remove this student from your classroom?"
              )}
            </div>
            <div className="text-muted small mt-2">
              This will only remove them from your view. The student account will still exist in the system and can be re-added later.
            </div>
            <div className="btn-wrapper d-flex flex-wrap justify-content-center gap-2 mt-4">
              <Button
                variant="secondary"
                className="px-4 py-2"
                onClick={() => setShowRemoveModal(false)}
              >
                Cancel
              </Button>
              <Button
                variant="warning"
                className="px-4 py-2"
                onClick={handleRemoveConfirm}
                disabled={removing}
              >
                {removing ? "Removing..." : "Yes, Remove"}
              </Button>
            </div>
          </div>
        </Modal.Body>
      </Modal>
    </div>
  );
};

export default InstituteDashboard;