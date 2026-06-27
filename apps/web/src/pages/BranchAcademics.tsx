import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type AcademicYear = {
  id: string;
  name: string;
  isCurrent: boolean;
};

type ClassLevel = {
  id: string;
  name: string;
  sortOrder: number | null;
};

type SchoolGrade = 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7' | 'G8' | 'F1' | 'F2' | 'F3' | 'F4';

type ClassRoom = {
  id: string;
  name: string;
  capacity: number | null;
  branchId: string;
  academicYearId: string;
  levelId: string;
  gradeCode: SchoolGrade;
  section: string | null;
  roomNumber: string | null;
  level: { id: string; name: string };
  academicYear: { id: string; name: string; isCurrent: boolean };
};

type Subject = {
  id: string;
  name: string;
  code: string;
};

type Teacher = {
  id: string;
  firstName: string;
  lastName: string;
  staffNo: string | null;
  status: 'ACTIVE' | 'INACTIVE';
};

type TeacherAssignment = {
  id: string;
  teacher: { id: string; firstName: string; lastName: string; staffNo: string | null };
  subject: { id: string; name: string; code: string };
  classRoom: { id: string; name: string; branchId: string };
  academicYear: { id: string; name: string; isCurrent: boolean };
  createdAt: string;
};

type MetaResponse = {
  branchScopeId: string | null;
  years: AcademicYear[];
  levels: ClassLevel[];
  classes: ClassRoom[];
  subjects: Subject[];
  teachers: Teacher[];
  assignments: TeacherAssignment[];
};

type PromotionClassPlan = {
  sourceClassId: string;
  sourceClassName: string;
  sourceGradeCode: SchoolGrade;
  sourceSection: string | null;
  action: 'PROMOTE' | 'GRADUATE';
  targetGradeCode: SchoolGrade | null;
  targetSection: string | null;
  targetClassId: string | null;
  targetClassName: string | null;
  createNeeded: boolean;
};

type PromotionStudentPlan = {
  enrollmentId: string;
  studentId: string;
  admissionNo: string;
  studentName: string;
  sourceClassName: string;
  action: 'PROMOTE' | 'GRADUATE' | 'SKIP_ALREADY_ENROLLED';
  targetGradeCode: SchoolGrade | null;
  targetSection: string | null;
  targetClassId: string | null;
};

type PromotionPreviewResponse = {
  branchId: string;
  summary: {
    sourceClasses: number;
    targetClasses: number;
    missingTargetClasses: number;
    totalStudents: number;
    promotableStudents: number;
    graduatingStudents: number;
    skippedAlreadyEnrolled: number;
  };
  classPlans: PromotionClassPlan[];
  studentPlans: PromotionStudentPlan[];
  truncatedStudents: boolean;
};

type PromotionExecuteResponse = {
  ok: boolean;
  summary: PromotionPreviewResponse['summary'] & {
    createdClasses: number;
    promotedStudents: number;
    graduatingStudents: number;
    skippedAlreadyEnrolled: number;
  };
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const teacherLabel = (teacher?: { firstName: string; lastName: string; staffNo?: string | null } | null) => {
  if (!teacher) return '-';
  return teacher.staffNo
    ? `${teacher.firstName} ${teacher.lastName} (${teacher.staffNo})`
    : `${teacher.firstName} ${teacher.lastName}`;
};

const gradeOptions: { value: SchoolGrade; label: string; level: 'Hoose' | 'Dhexe' | 'Sare' }[] = [
  { value: 'G1', label: 'Grade 1', level: 'Hoose' },
  { value: 'G2', label: 'Grade 2', level: 'Hoose' },
  { value: 'G3', label: 'Grade 3', level: 'Hoose' },
  { value: 'G4', label: 'Grade 4', level: 'Hoose' },
  { value: 'G5', label: 'Grade 5', level: 'Dhexe' },
  { value: 'G6', label: 'Grade 6', level: 'Dhexe' },
  { value: 'G7', label: 'Grade 7', level: 'Dhexe' },
  { value: 'G8', label: 'Grade 8', level: 'Dhexe' },
  { value: 'F1', label: 'Form 1', level: 'Sare' },
  { value: 'F2', label: 'Form 2', level: 'Sare' },
  { value: 'F3', label: 'Form 3', level: 'Sare' },
  { value: 'F4', label: 'Form 4', level: 'Sare' },
];

const levelForGrade = (gradeCode: SchoolGrade) => gradeOptions.find((item) => item.value === gradeCode)?.level ?? 'Hoose';

type BranchAcademicsView = 'all' | 'classes' | 'subjects' | 'assignments';

export function BranchAcademicsPage({
  selectedBranchId,
  view = 'all',
}: {
  selectedBranchId: string | null;
  view?: BranchAcademicsView;
}) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [meta, setMeta] = useState<MetaResponse | null>(null);

  const [levelForm, setLevelForm] = useState({ name: '', sortOrder: '' });
  const [editingLevel, setEditingLevel] = useState<ClassLevel | null>(null);
  const [levelEditForm, setLevelEditForm] = useState({ name: '', sortOrder: '' });

  const [classForm, setClassForm] = useState({
    gradeCode: 'G1' as SchoolGrade,
    section: '',
    roomNumber: '',
    academicYearId: '',
    capacity: '',
  });
  const [editingClass, setEditingClass] = useState<ClassRoom | null>(null);
  const [classEditForm, setClassEditForm] = useState({
    gradeCode: 'G1' as SchoolGrade,
    section: '',
    roomNumber: '',
    academicYearId: '',
    capacity: '',
  });

  const [subjectForm, setSubjectForm] = useState({ name: '', code: '' });
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [subjectEditForm, setSubjectEditForm] = useState({ name: '', code: '' });

  const [assignmentForm, setAssignmentForm] = useState({
    teacherId: '',
    subjectId: '',
    classRoomId: '',
    academicYearId: '',
  });

  const [promotionForm, setPromotionForm] = useState({
    sourceAcademicYearId: '',
    targetAcademicYearId: '',
    createMissingClasses: true,
  });
  const [promotionPreview, setPromotionPreview] = useState<PromotionPreviewResponse | null>(null);
  const [promotionLoading, setPromotionLoading] = useState(false);
  const [promotionExecuting, setPromotionExecuting] = useState(false);

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
      const data = await apiRequest<MetaResponse>(`/academics/meta${query}`, {}, accessToken);
      setMeta(data);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load academics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken, selectedBranchId]);

  useEffect(() => {
    if (!meta) return;
    const defaultYear = meta.years.find((item) => item.isCurrent)?.id ?? meta.years[0]?.id ?? '';
    const defaultSourceYear = defaultYear;
    const defaultTargetYear = meta.years.find((item) => item.id !== defaultSourceYear)?.id ?? '';
    const defaultTeacher = meta.teachers[0]?.id ?? '';
    const defaultClass = meta.classes[0]?.id ?? '';
    const defaultSubject = meta.subjects[0]?.id ?? '';

    setClassForm((prev) => ({
      ...prev,
      academicYearId: prev.academicYearId || defaultYear,
    }));
    setAssignmentForm((prev) => ({
      ...prev,
      teacherId: prev.teacherId || defaultTeacher,
      subjectId: prev.subjectId || defaultSubject,
      classRoomId: prev.classRoomId || defaultClass,
      academicYearId: prev.academicYearId || defaultYear,
    }));
    setPromotionForm((prev) => ({
      ...prev,
      sourceAcademicYearId: prev.sourceAcademicYearId || defaultSourceYear,
      targetAcademicYearId: prev.targetAcademicYearId || defaultTargetYear,
    }));
  }, [meta]);

  const stats = useMemo(() => {
    if (!meta) return { classes: 0, levels: 0, subjects: 0, assignments: 0 };
    return {
      classes: meta.classes.length,
      levels: meta.levels.length,
      subjects: meta.subjects.length,
      assignments: meta.assignments.length,
    };
  }, [meta]);

  const showLevels = view === 'all';
  const showClasses = view === 'all' || view === 'classes';
  const showSubjects = view === 'all' || view === 'subjects';
  const showAssignments = view === 'all' || view === 'assignments';

  const runAction = async (action: () => Promise<void>, successMessage: string) => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await action();
      setSuccess(successMessage);
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Request failed');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLevel = async () => {
    if (!accessToken) return;
    if (!levelForm.name.trim()) {
      setError('Class level name is required.');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        '/academics/class-levels',
        {
          method: 'POST',
          body: JSON.stringify({
            name: levelForm.name.trim(),
            sortOrder: levelForm.sortOrder.trim() ? Number(levelForm.sortOrder) : undefined,
          }),
        },
        accessToken
      );
      setLevelForm({ name: '', sortOrder: '' });
    }, 'Class level created.');
  };

  const startEditLevel = (level: ClassLevel) => {
    setEditingLevel(level);
    setLevelEditForm({
      name: level.name,
      sortOrder: level.sortOrder === null ? '' : String(level.sortOrder),
    });
  };

  const handleUpdateLevel = async () => {
    if (!accessToken || !editingLevel) return;
    if (!levelEditForm.name.trim()) {
      setError('Class level name is required.');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        `/academics/class-levels/${editingLevel.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: levelEditForm.name.trim(),
            sortOrder: levelEditForm.sortOrder.trim() ? Number(levelEditForm.sortOrder) : null,
          }),
        },
        accessToken
      );
      setEditingLevel(null);
    }, 'Class level updated.');
  };

  const handleDeleteLevel = async (levelId: string) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/academics/class-levels/${levelId}`, { method: 'DELETE' }, accessToken);
      if (editingLevel?.id === levelId) {
        setEditingLevel(null);
      }
    }, 'Class level deleted.');
  };

  const handleCreateClass = async () => {
    if (!accessToken || !meta) return;
    if (!classForm.academicYearId || !classForm.gradeCode) {
      setError('Academic year and grade are required.');
      return;
    }
    if (classForm.section && !/^[A-Za-z]{1,3}$/.test(classForm.section.trim())) {
      setError('Section must be letters A-Z (max 3 characters).');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        '/academics/classes',
        {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId ?? meta.branchScopeId ?? undefined,
            academicYearId: classForm.academicYearId,
            gradeCode: classForm.gradeCode,
            section: classForm.section.trim() ? classForm.section.trim().toUpperCase() : null,
            roomNumber: classForm.roomNumber.trim() ? classForm.roomNumber.trim() : null,
            capacity: classForm.capacity.trim() ? Number(classForm.capacity) : undefined,
          }),
        },
        accessToken
      );
      setClassForm((prev) => ({ ...prev, section: '', roomNumber: '', capacity: '' }));
    }, 'Class created.');
  };

  const startEditClass = (classRoom: ClassRoom) => {
    setEditingClass(classRoom);
    setClassEditForm({
      gradeCode: classRoom.gradeCode,
      section: classRoom.section ?? '',
      roomNumber: classRoom.roomNumber ?? '',
      academicYearId: classRoom.academicYearId,
      capacity: classRoom.capacity === null ? '' : String(classRoom.capacity),
    });
  };

  const handleUpdateClass = async () => {
    if (!accessToken || !editingClass || !meta) return;
    if (!classEditForm.academicYearId || !classEditForm.gradeCode) {
      setError('Academic year and grade are required.');
      return;
    }
    if (classEditForm.section && !/^[A-Za-z]{1,3}$/.test(classEditForm.section.trim())) {
      setError('Section must be letters A-Z (max 3 characters).');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        `/academics/classes/${editingClass.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            branchId: selectedBranchId ?? meta.branchScopeId ?? undefined,
            academicYearId: classEditForm.academicYearId,
            gradeCode: classEditForm.gradeCode,
            section: classEditForm.section.trim() ? classEditForm.section.trim().toUpperCase() : null,
            roomNumber: classEditForm.roomNumber.trim() ? classEditForm.roomNumber.trim() : null,
            capacity: classEditForm.capacity.trim() ? Number(classEditForm.capacity) : null,
          }),
        },
        accessToken
      );
      setEditingClass(null);
    }, 'Class updated.');
  };

  const handleDeleteClass = async (classRoomId: string) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/academics/classes/${classRoomId}`, { method: 'DELETE' }, accessToken);
      if (editingClass?.id === classRoomId) {
        setEditingClass(null);
      }
    }, 'Class deleted.');
  };

  const handleCreateSubject = async () => {
    if (!accessToken) return;
    if (!subjectForm.name.trim() || !subjectForm.code.trim()) {
      setError('Subject name and code are required.');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        '/academics/subjects',
        {
          method: 'POST',
          body: JSON.stringify({
            name: subjectForm.name.trim(),
            code: subjectForm.code.trim().toUpperCase(),
          }),
        },
        accessToken
      );
      setSubjectForm((prev) => ({ ...prev, name: '', code: '' }));
    }, 'Subject created.');
  };

  const startEditSubject = (subject: Subject) => {
    setEditingSubject(subject);
    setSubjectEditForm({
      name: subject.name,
      code: subject.code,
    });
  };

  const handleUpdateSubject = async () => {
    if (!accessToken || !editingSubject) return;
    if (!subjectEditForm.name.trim() || !subjectEditForm.code.trim()) {
      setError('Subject name and code are required.');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        `/academics/subjects/${editingSubject.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: subjectEditForm.name.trim(),
            code: subjectEditForm.code.trim().toUpperCase(),
          }),
        },
        accessToken
      );
      setEditingSubject(null);
    }, 'Subject updated.');
  };

  const handleDeleteSubject = async (subjectId: string) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/academics/subjects/${subjectId}`, { method: 'DELETE' }, accessToken);
      if (editingSubject?.id === subjectId) {
        setEditingSubject(null);
      }
    }, 'Subject deleted.');
  };

  const handleCreateAssignment = async () => {
    if (!accessToken) return;
    if (!assignmentForm.teacherId || !assignmentForm.subjectId || !assignmentForm.classRoomId) {
      setError('Teacher, subject, and class are required for assignment.');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        '/academics/assignments',
        {
          method: 'POST',
          body: JSON.stringify({
            teacherId: assignmentForm.teacherId,
            subjectId: assignmentForm.subjectId,
            classRoomId: assignmentForm.classRoomId,
            academicYearId: assignmentForm.academicYearId || undefined,
          }),
        },
        accessToken
      );
    }, 'Teacher assignment created.');
  };

  const handleDeleteAssignment = async (assignmentId: string) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/academics/assignments/${assignmentId}`, { method: 'DELETE' }, accessToken);
    }, 'Teacher assignment deleted.');
  };

  const handlePreviewPromotion = async () => {
    if (!accessToken || !meta) return;
    if (!promotionForm.sourceAcademicYearId || !promotionForm.targetAcademicYearId) {
      setError('Source and target academic years are required for promotion preview.');
      return;
    }

    setPromotionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const preview = await apiRequest<PromotionPreviewResponse>(
        '/academics/promotions/preview',
        {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId ?? meta.branchScopeId ?? undefined,
            sourceAcademicYearId: promotionForm.sourceAcademicYearId,
            targetAcademicYearId: promotionForm.targetAcademicYearId,
          }),
        },
        accessToken
      );
      setPromotionPreview(preview);
      setSuccess('Promotion preview generated.');
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to generate promotion preview');
    } finally {
      setPromotionLoading(false);
    }
  };

  const handleExecutePromotion = async () => {
    if (!accessToken || !meta) return;
    if (!promotionForm.sourceAcademicYearId || !promotionForm.targetAcademicYearId) {
      setError('Source and target academic years are required for promotion execution.');
      return;
    }

    setPromotionExecuting(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await apiRequest<PromotionExecuteResponse>(
        '/academics/promotions/execute',
        {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId ?? meta.branchScopeId ?? undefined,
            sourceAcademicYearId: promotionForm.sourceAcademicYearId,
            targetAcademicYearId: promotionForm.targetAcademicYearId,
            createMissingClasses: promotionForm.createMissingClasses,
          }),
        },
        accessToken
      );
      setSuccess(
        `Promotion completed. ${result.summary.promotedStudents} students promoted, ${result.summary.graduatingStudents} graduated.`
      );
      setPromotionPreview(null);
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to execute promotion');
    } finally {
      setPromotionExecuting(false);
    }
  };
  if (loading) {
    return (
      <section className="panel">
        <h3>Loading academics...</h3>
      </section>
    );
  }

  if (!meta) {
    return (
      <section className="panel">
        <h3>No data available.</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Classes</p>
          <h3>{stats.classes}</h3>
          <span className="muted">Current branch scope</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Class levels</p>
          <h3>{stats.levels}</h3>
          <span className="muted">Hoose / Dhexe / Sare</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Subjects</p>
          <h3>{stats.subjects}</h3>
          <span className="muted">Curriculum catalog</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Assignments</p>
          <h3>{stats.assignments}</h3>
          <span className="muted">Teacher + subject + class</span>
        </div>
      </section>

      {error ? <div className="error">{error}</div> : null}
      {success ? <div className="hint">{success}</div> : null}

      {showLevels ? (
        <section className="panel">
        <div className="panel-head">
          <h4>Academic structure</h4>
          <span className="pill">Branch Admin</span>
        </div>

        <div className="form-stack">
          <div className="form-section">
            <div className="form-section-title">Create class level</div>
            <div className="form-grid three">
              <label className="field">
                <span>Level name</span>
                <input
                  className="input"
                  value={levelForm.name}
                  onChange={(event) => setLevelForm((prev) => ({ ...prev, name: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Sort order</span>
                <input
                  className="input"
                  type="number"
                  value={levelForm.sortOrder}
                  onChange={(event) => setLevelForm((prev) => ({ ...prev, sortOrder: event.target.value }))}
                />
              </label>
              <div className="form-row-actions">
                <button className="primary-button compact" type="button" onClick={handleCreateLevel} disabled={saving}>
                  Add level
                </button>
              </div>
            </div>
          </div>

          {editingLevel ? (
            <div className="form-section">
              <div className="form-section-title">Edit class level</div>
              <div className="form-grid three">
                <label className="field">
                  <span>Level name</span>
                  <input
                    className="input"
                    value={levelEditForm.name}
                    onChange={(event) => setLevelEditForm((prev) => ({ ...prev, name: event.target.value }))}
                  />
                </label>
                <label className="field">
                  <span>Sort order</span>
                  <input
                    className="input"
                    type="number"
                    value={levelEditForm.sortOrder}
                    onChange={(event) => setLevelEditForm((prev) => ({ ...prev, sortOrder: event.target.value }))}
                  />
                </label>
                <div className="form-row-actions">
                  <button className="primary-button compact" type="button" onClick={handleUpdateLevel} disabled={saving}>
                    Save level
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <div className="table">
            {meta.levels.map((level) => (
              <div key={level.id} className="table-row compact">
                <div>
                  <strong>{level.name}</strong>
                </div>
                <div className="muted">Sort: {level.sortOrder ?? '-'}</div>
                <div className="muted">Levels</div>
                <div className="row-actions">
                  <button className="ghost-button" type="button" onClick={() => startEditLevel(level)}>
                    Edit
                  </button>
                  <button className="ghost-button danger" type="button" onClick={() => handleDeleteLevel(level.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
            {meta.levels.length === 0 ? <div className="muted">No class levels yet.</div> : null}
          </div>
        </div>
        </section>
      ) : null}

      {showClasses || showSubjects ? (
        <section className="panel-grid">
          {showClasses ? (
            <section className="panel">
          <div className="panel-head">
            <h4>Classes</h4>
            <span className="pill">Branch scope</span>
          </div>

          <div className="form-section">
            <div className="form-section-title">Create class</div>
            <div className="form-grid">
              <label className="field">
                <span>Grade</span>
                <select
                  className="select"
                  value={classForm.gradeCode}
                  onChange={(event) => setClassForm((prev) => ({ ...prev, gradeCode: event.target.value as SchoolGrade }))}
                >
                  {gradeOptions.map((grade) => (
                    <option key={grade.value} value={grade.value}>
                      {grade.label} ({grade.level})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Academic year</span>
                <select
                  className="select"
                  value={classForm.academicYearId}
                  onChange={(event) => setClassForm((prev) => ({ ...prev, academicYearId: event.target.value }))}
                >
                  <option value="">Select year</option>
                  {meta.years.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Section (A-Z)</span>
                <input
                  className="input"
                  value={classForm.section}
                  maxLength={3}
                  onChange={(event) => setClassForm((prev) => ({ ...prev, section: event.target.value.toUpperCase() }))}
                />
              </label>
              <label className="field">
                <span>Room number</span>
                <input
                  className="input"
                  value={classForm.roomNumber}
                  onChange={(event) => setClassForm((prev) => ({ ...prev, roomNumber: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Capacity</span>
                <input
                  className="input"
                  type="number"
                  min="1"
                  value={classForm.capacity}
                  onChange={(event) => setClassForm((prev) => ({ ...prev, capacity: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Stage</span>
                <input className="input" value={levelForGrade(classForm.gradeCode)} readOnly />
              </label>
            </div>
            <div className="form-actions">
              <button className="primary-button compact" type="button" onClick={handleCreateClass} disabled={saving}>
                Create class
              </button>
            </div>
          </div>

          {editingClass ? (
            <div className="form-section">
              <div className="form-section-title">Edit class</div>
              <div className="form-grid">
                <label className="field">
                  <span>Grade</span>
                  <select
                    className="select"
                    value={classEditForm.gradeCode}
                    onChange={(event) =>
                      setClassEditForm((prev) => ({ ...prev, gradeCode: event.target.value as SchoolGrade }))
                    }
                  >
                    {gradeOptions.map((grade) => (
                      <option key={grade.value} value={grade.value}>
                        {grade.label} ({grade.level})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Academic year</span>
                  <select
                    className="select"
                    value={classEditForm.academicYearId}
                    onChange={(event) => setClassEditForm((prev) => ({ ...prev, academicYearId: event.target.value }))}
                  >
                    <option value="">Select year</option>
                    {meta.years.map((year) => (
                      <option key={year.id} value={year.id}>
                        {year.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Section (A-Z)</span>
                  <input
                    className="input"
                    value={classEditForm.section}
                    maxLength={3}
                    onChange={(event) => setClassEditForm((prev) => ({ ...prev, section: event.target.value.toUpperCase() }))}
                  />
                </label>
                <label className="field">
                  <span>Room number</span>
                  <input
                    className="input"
                    value={classEditForm.roomNumber}
                    onChange={(event) => setClassEditForm((prev) => ({ ...prev, roomNumber: event.target.value }))}
                  />
                </label>
                <label className="field">
                  <span>Capacity</span>
                  <input
                    className="input"
                    type="number"
                    min="1"
                    value={classEditForm.capacity}
                    onChange={(event) => setClassEditForm((prev) => ({ ...prev, capacity: event.target.value }))}
                  />
                </label>
                <label className="field">
                  <span>Stage</span>
                  <input className="input" value={levelForGrade(classEditForm.gradeCode)} readOnly />
                </label>
              </div>
              <div className="form-actions">
                <button className="primary-button compact" type="button" onClick={handleUpdateClass} disabled={saving}>
                  Save class
                </button>
                <button className="ghost-button" type="button" onClick={() => setEditingClass(null)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          <div className="table">
            {meta.classes.map((classRoom) => (
              <div key={classRoom.id} className="table-row compact">
                <div>
                  <strong>{classRoom.name}</strong>
                  <div className="muted">
                    {classRoom.level.name} - {classRoom.academicYear.name}
                  </div>
                </div>
                <div className="muted">Capacity: {classRoom.capacity ?? '-'}</div>
                <div className="muted">Room: {classRoom.roomNumber ?? '-'}</div>
                <div className="row-actions">
                  <button className="ghost-button" type="button" onClick={() => startEditClass(classRoom)}>
                    Edit
                  </button>
                  <button className="ghost-button danger" type="button" onClick={() => handleDeleteClass(classRoom.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
            {meta.classes.length === 0 ? <div className="muted">No classes created yet.</div> : null}
          </div>

          <div className="form-section">
            <div className="form-section-title">Year rollover and promotion</div>
            <div className="form-grid three">
              <label className="field">
                <span>Source academic year</span>
                <select
                  className="select"
                  value={promotionForm.sourceAcademicYearId}
                  onChange={(event) =>
                    setPromotionForm((prev) => ({ ...prev, sourceAcademicYearId: event.target.value }))
                  }
                >
                  <option value="">Select source year</option>
                  {meta.years.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Target academic year</span>
                <select
                  className="select"
                  value={promotionForm.targetAcademicYearId}
                  onChange={(event) =>
                    setPromotionForm((prev) => ({ ...prev, targetAcademicYearId: event.target.value }))
                  }
                >
                  <option value="">Select target year</option>
                  {meta.years.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Create missing target classes</span>
                <select
                  className="select"
                  value={promotionForm.createMissingClasses ? 'YES' : 'NO'}
                  onChange={(event) =>
                    setPromotionForm((prev) => ({ ...prev, createMissingClasses: event.target.value === 'YES' }))
                  }
                >
                  <option value="YES">Yes</option>
                  <option value="NO">No</option>
                </select>
              </label>
            </div>
            <div className="form-actions">
              <button
                className="ghost-button"
                type="button"
                onClick={handlePreviewPromotion}
                disabled={promotionLoading || promotionExecuting}
              >
                {promotionLoading ? 'Preparing...' : 'Preview promotion'}
              </button>
              <button
                className="primary-button compact"
                type="button"
                onClick={handleExecutePromotion}
                disabled={promotionExecuting || promotionLoading}
              >
                {promotionExecuting ? 'Executing...' : 'Execute promotion'}
              </button>
            </div>
          </div>

          {promotionPreview ? (
            <div className="table">
              <div className="table-row compact">
                <div>
                  <strong>Promotion preview</strong>
                  <div className="muted">
                    {promotionPreview.summary.promotableStudents} promotable,{' '}
                    {promotionPreview.summary.graduatingStudents} graduating,{' '}
                    {promotionPreview.summary.skippedAlreadyEnrolled} already in target year
                  </div>
                </div>
                <div className="muted">
                  Missing target classes: {promotionPreview.summary.missingTargetClasses}
                </div>
                <div className="muted">Total students: {promotionPreview.summary.totalStudents}</div>
                <div className="muted">Preview</div>
              </div>
              {promotionPreview.classPlans.map((item) => (
                <div key={item.sourceClassId} className="table-row compact">
                  <div>
                    <strong>{item.sourceClassName}</strong>
                    <div className="muted">{item.sourceGradeCode}</div>
                  </div>
                  <div className="muted">
                    {item.action === 'GRADUATE'
                      ? 'Graduating class'
                      : `To ${item.targetGradeCode}${item.targetSection ? ` ${item.targetSection}` : ''}`}
                  </div>
                  <div className="muted">
                    {item.action === 'PROMOTE'
                      ? item.targetClassName
                        ? `Target: ${item.targetClassName}`
                        : item.createNeeded
                          ? 'Target class will be created'
                          : 'Target class unavailable'
                      : '-'}
                  </div>
                  <div className="muted">{item.action}</div>
                </div>
              ))}
              {promotionPreview.truncatedStudents ? (
                <div className="muted">Student preview is truncated to first 100 rows.</div>
              ) : null}
            </div>
          ) : null}
            </section>
          ) : null}

          {showSubjects ? (
            <section className="panel">
          <div className="panel-head">
            <h4>Subjects</h4>
            <span className="pill">Curriculum</span>
          </div>

          <div className="form-section">
            <div className="form-section-title">Create subject</div>
            <div className="form-grid three">
              <label className="field">
                <span>Subject name</span>
                <input
                  className="input"
                  value={subjectForm.name}
                  onChange={(event) => setSubjectForm((prev) => ({ ...prev, name: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Subject code</span>
                <input
                  className="input"
                  value={subjectForm.code}
                  onChange={(event) => setSubjectForm((prev) => ({ ...prev, code: event.target.value.toUpperCase() }))}
                />
              </label>
            </div>
            <div className="form-actions">
              <button className="primary-button compact" type="button" onClick={handleCreateSubject} disabled={saving}>
                Create subject
              </button>
            </div>
          </div>

          {editingSubject ? (
            <div className="form-section">
              <div className="form-section-title">Edit subject</div>
              <div className="form-grid three">
                <label className="field">
                  <span>Subject name</span>
                  <input
                    className="input"
                    value={subjectEditForm.name}
                    onChange={(event) => setSubjectEditForm((prev) => ({ ...prev, name: event.target.value }))}
                  />
                </label>
                <label className="field">
                  <span>Subject code</span>
                  <input
                    className="input"
                    value={subjectEditForm.code}
                    onChange={(event) => setSubjectEditForm((prev) => ({ ...prev, code: event.target.value.toUpperCase() }))}
                  />
                </label>
              </div>
              <div className="form-actions">
                <button className="primary-button compact" type="button" onClick={handleUpdateSubject} disabled={saving}>
                  Save subject
                </button>
                <button className="ghost-button" type="button" onClick={() => setEditingSubject(null)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          <div className="table">
            {meta.subjects.map((subject) => (
              <div key={subject.id} className="table-row compact">
                <div>
                  <strong>{subject.name}</strong>
                  <div className="muted">{subject.code}</div>
                </div>
                <div className="muted">All grades</div>
                <div className="muted">Global catalog</div>
                <div className="row-actions">
                  <button className="ghost-button" type="button" onClick={() => startEditSubject(subject)}>
                    Edit
                  </button>
                  <button className="ghost-button danger" type="button" onClick={() => handleDeleteSubject(subject.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
            {meta.subjects.length === 0 ? <div className="muted">No subjects yet.</div> : null}
          </div>
            </section>
          ) : null}
        </section>
      ) : null}

      {showAssignments ? (
        <section className="panel">
        <div className="panel-head">
          <h4>Teacher assignments</h4>
          <span className="pill">Class delivery</span>
        </div>

        <div className="form-section">
          <div className="form-section-title">Assign teacher</div>
          <div className="form-grid">
            <label className="field">
              <span>Teacher</span>
              <select
                className="select"
                value={assignmentForm.teacherId}
                onChange={(event) => setAssignmentForm((prev) => ({ ...prev, teacherId: event.target.value }))}
              >
                <option value="">Select teacher</option>
                {meta.teachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {teacherLabel(teacher)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Subject</span>
              <select
                className="select"
                value={assignmentForm.subjectId}
                onChange={(event) => setAssignmentForm((prev) => ({ ...prev, subjectId: event.target.value }))}
              >
                <option value="">Select subject</option>
                {meta.subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name} ({subject.code})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Class</span>
              <select
                className="select"
                value={assignmentForm.classRoomId}
                onChange={(event) => setAssignmentForm((prev) => ({ ...prev, classRoomId: event.target.value }))}
              >
                <option value="">Select class</option>
                {meta.classes.map((classRoom) => (
                  <option key={classRoom.id} value={classRoom.id}>
                    {classRoom.name} ({classRoom.level.name})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Academic year</span>
              <select
                className="select"
                value={assignmentForm.academicYearId}
                onChange={(event) => setAssignmentForm((prev) => ({ ...prev, academicYearId: event.target.value }))}
              >
                <option value="">Use class year</option>
                {meta.years.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleCreateAssignment} disabled={saving}>
              Create assignment
            </button>
          </div>
        </div>

        <div className="table">
          {meta.assignments.map((assignment) => (
            <div key={assignment.id} className="table-row">
              <div>
                <strong>{teacherLabel(assignment.teacher)}</strong>
                <div className="muted">{assignment.classRoom.name}</div>
              </div>
              <div className="muted">
                {assignment.subject.name} ({assignment.subject.code})
              </div>
              <div className="muted">{assignment.academicYear.name}</div>
              <div className="muted">{formatDate(assignment.createdAt)}</div>
              <div className="row-actions">
                <button
                  className="ghost-button danger"
                  type="button"
                  onClick={() => handleDeleteAssignment(assignment.id)}
                  disabled={saving}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          {meta.assignments.length === 0 ? <div className="muted">No teacher assignments yet.</div> : null}
        </div>
        </section>
      ) : null}
    </div>
  );
}
