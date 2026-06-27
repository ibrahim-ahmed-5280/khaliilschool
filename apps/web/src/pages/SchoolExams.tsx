import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth, type RoleId } from '../auth';

type ExamStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
type ExamSchemeMode = 'FOUR_EXAMS' | 'FIVE_EXAMS';
type ExamType =
  | 'MONTHLY_1'
  | 'MONTHLY_2'
  | 'TERM'
  | 'MONTHLY_3'
  | 'FINAL'
  | 'EXAM_1'
  | 'EXAM_2'
  | 'EXAM_3'
  | 'EXAM_4';

type ExamSubjectRule = {
  id: string;
  subjectId: string;
  maxMarks: number;
  passMarks: number;
  _count?: { results: number };
  subject: {
    id: string;
    name: string;
    code: string;
  };
};

type Exam = {
  id: string;
  name: string;
  status: ExamStatus;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  examType: ExamType | null;
  examTypeLabel: string | null;
  weightPercent: number | null;
  academicYear: { id: string; name: string; isCurrent: boolean };
  subjects: ExamSubjectRule[];
};

type ExamScheme = {
  id: string;
  tenantId: string;
  academicYearId: string;
  mode: ExamSchemeMode;
  weights: Record<string, number> | null;
  allowedTypes: ExamType[];
  academicYear: { id: string; name: string; isCurrent: boolean };
};

type ExamsMetaResponse = {
  branchScopeId: string | null;
  years: { id: string; name: string; isCurrent: boolean }[];
  subjects: { id: string; name: string; code: string }[];
  schemes: ExamScheme[];
  exams: Exam[];
  examTypeLabels: Record<ExamType, string>;
};

const formatDate = (value?: string | null) => {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export function SchoolExamsPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [meta, setMeta] = useState<ExamsMetaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examForm, setExamForm] = useState({
    name: '',
    academicYearId: '',
    examType: '' as ExamType | '',
    startsAt: '',
    endsAt: '',
  });

  const [schemeForm, setSchemeForm] = useState({
    academicYearId: '',
    mode: 'FIVE_EXAMS' as ExamSchemeMode,
    exam1Weight: '25',
    exam2Weight: '25',
    exam3Weight: '25',
    exam4Weight: '25',
  });

  const [subjectForms, setSubjectForms] = useState<Record<string, { subjectId: string; maxMarks: string; passMarks: string }>>({});
  const [ruleEdits, setRuleEdits] = useState<Record<string, { maxMarks: string; passMarks: string }>>({});

  const tenantRoles: RoleId[] = state.status === 'authenticated' ? (state.context.tenantRoles as RoleId[]) : [];
  const canManage = tenantRoles.some((role) =>
    role === 'SCHOOL_ADMIN' || role === 'BRANCH_ADMIN' || role === 'EXAM_CONTROLLER'
  );

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
      const data = await apiRequest<ExamsMetaResponse>(`/exams/meta${query}`, {}, accessToken);
      setMeta(data);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load exams');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken, selectedBranchId]);

  useEffect(() => {
    if (!meta) return;
    const defaultYear = meta.years.find((year) => year.isCurrent)?.id ?? meta.years[0]?.id ?? '';
    setExamForm((prev) => ({
      ...prev,
      academicYearId: prev.academicYearId || defaultYear,
    }));
    setSchemeForm((prev) => ({
      ...prev,
      academicYearId: prev.academicYearId || defaultYear,
    }));
  }, [meta]);

  useEffect(() => {
    if (!meta) return;
    const nextRuleEdits: Record<string, { maxMarks: string; passMarks: string }> = {};
    meta.exams.forEach((exam) => {
      exam.subjects.forEach((rule) => {
        nextRuleEdits[rule.id] = { maxMarks: String(rule.maxMarks), passMarks: String(rule.passMarks) };
      });
    });
    setRuleEdits(nextRuleEdits);
  }, [meta]);

  const schemeByYearId = useMemo(() => {
    const map = new Map<string, ExamScheme>();
    (meta?.schemes ?? []).forEach((scheme) => map.set(scheme.academicYearId, scheme));
    return map;
  }, [meta]);

  const activeScheme = useMemo(() => schemeByYearId.get(examForm.academicYearId), [schemeByYearId, examForm.academicYearId]);

  const usedExamTypesInYear = useMemo(() => {
    const set = new Set<ExamType>();
    (meta?.exams ?? [])
      .filter((exam) => exam.academicYear.id === examForm.academicYearId)
      .forEach((exam) => {
        if (exam.examType) set.add(exam.examType);
      });
    return set;
  }, [meta, examForm.academicYearId]);

  const availableExamTypes = useMemo(() => {
    if (!meta || !activeScheme) return [] as ExamType[];
    const currentEditingType = editingExamId
      ? meta.exams.find((exam) => exam.id === editingExamId)?.examType
      : null;
    return activeScheme.allowedTypes.filter((type) => type === currentEditingType || !usedExamTypesInYear.has(type));
  }, [meta, activeScheme, usedExamTypesInYear, editingExamId]);

  useEffect(() => {
    if (!meta || !activeScheme) return;
    if (examForm.examType && availableExamTypes.includes(examForm.examType as ExamType)) return;
    setExamForm((prev) => ({
      ...prev,
      examType: availableExamTypes[0] ?? '',
    }));
  }, [meta, activeScheme, availableExamTypes]);

  const stats = useMemo(() => {
    const exams = meta?.exams ?? [];
    return {
      total: exams.length,
      published: exams.filter((exam) => exam.status === 'PUBLISHED').length,
      draft: exams.filter((exam) => exam.status === 'DRAFT').length,
      closed: exams.filter((exam) => exam.status === 'CLOSED').length,
      rules: exams.reduce((sum, exam) => sum + exam.subjects.length, 0),
    };
  }, [meta]);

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

  const resetExamForm = () => {
    const defaultYear = meta?.years.find((year) => year.isCurrent)?.id ?? meta?.years[0]?.id ?? '';
    const scheme = defaultYear ? schemeByYearId.get(defaultYear) : undefined;
    setExamForm({
      name: '',
      academicYearId: defaultYear,
      examType: scheme?.allowedTypes[0] ?? '',
      startsAt: '',
      endsAt: '',
    });
    setEditingExamId(null);
  };

  const handleSaveScheme = async () => {
    if (!accessToken) return;
    if (!schemeForm.academicYearId) {
      setError('Academic year is required for exam scheme.');
      return;
    }

    const payload =
      schemeForm.mode === 'FOUR_EXAMS'
        ? {
            academicYearId: schemeForm.academicYearId,
            mode: schemeForm.mode,
            weights: {
              EXAM_1: Number(schemeForm.exam1Weight),
              EXAM_2: Number(schemeForm.exam2Weight),
              EXAM_3: Number(schemeForm.exam3Weight),
              EXAM_4: Number(schemeForm.exam4Weight),
            },
          }
        : {
            academicYearId: schemeForm.academicYearId,
            mode: schemeForm.mode,
          };

    if (schemeForm.mode === 'FOUR_EXAMS') {
      const total =
        Number(schemeForm.exam1Weight) +
        Number(schemeForm.exam2Weight) +
        Number(schemeForm.exam3Weight) +
        Number(schemeForm.exam4Weight);
      if (total !== 100) {
        setError('Four-exam scheme weights must total exactly 100.');
        return;
      }
    }

    await runAction(async () => {
      await apiRequest('/exams/scheme', { method: 'POST', body: JSON.stringify(payload) }, accessToken);
    }, 'Exam scheme saved.');
  };

  const handleCreateOrUpdateExam = async () => {
    if (!accessToken || !meta) return;
    if (!examForm.academicYearId || !examForm.examType) {
      setError('Academic year and exam type are required.');
      return;
    }
    if (!activeScheme) {
      setError('Configure exam scheme for this academic year first.');
      return;
    }

    const payload = {
      branchId: selectedBranchId ?? meta.branchScopeId ?? undefined,
      name: examForm.name.trim() || undefined,
      academicYearId: examForm.academicYearId,
      examType: examForm.examType,
      startsAt: examForm.startsAt ? new Date(examForm.startsAt).toISOString() : null,
      endsAt: examForm.endsAt ? new Date(examForm.endsAt).toISOString() : null,
    };

    if (editingExamId) {
      await runAction(async () => {
        await apiRequest(`/exams/${editingExamId}`, { method: 'PATCH', body: JSON.stringify(payload) }, accessToken);
        resetExamForm();
      }, 'Exam updated.');
      return;
    }

    await runAction(async () => {
      await apiRequest('/exams', { method: 'POST', body: JSON.stringify(payload) }, accessToken);
      resetExamForm();
    }, 'Exam created.');
  };

  const handleEditExam = (exam: Exam) => {
    setEditingExamId(exam.id);
    setExamForm({
      name: exam.name,
      academicYearId: exam.academicYear.id,
      examType: exam.examType ?? '',
      startsAt: exam.startsAt ? exam.startsAt.slice(0, 16) : '',
      endsAt: exam.endsAt ? exam.endsAt.slice(0, 16) : '',
    });
    setError(null);
    setSuccess(null);
  };

  const handleDeleteExam = async (examId: string) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/exams/${examId}`, { method: 'DELETE' }, accessToken);
      if (editingExamId === examId) {
        resetExamForm();
      }
    }, 'Exam deleted.');
  };

  const handleStatusChange = async (examId: string, status: ExamStatus) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/exams/${examId}`, { method: 'PATCH', body: JSON.stringify({ status }) }, accessToken);
    }, `Exam moved to ${status}.`);
  };

  const handleAddRule = async (examId: string) => {
    if (!accessToken || !meta) return;
    const form = subjectForms[examId] ?? { subjectId: '', maxMarks: '', passMarks: '' };
    const maxMarks = Number(form.maxMarks);
    const passMarks = Number(form.passMarks);
    if (!form.subjectId || !Number.isFinite(maxMarks) || !Number.isFinite(passMarks)) {
      setError('Subject, max marks, and pass marks are required.');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        `/exams/${examId}/subjects`,
        { method: 'POST', body: JSON.stringify({ subjectId: form.subjectId, maxMarks, passMarks }) },
        accessToken
      );
      setSubjectForms((prev) => ({
        ...prev,
        [examId]: {
          subjectId: meta.subjects[0]?.id ?? '',
          maxMarks: '',
          passMarks: '',
        },
      }));
    }, 'Exam subject rule added.');
  };

  const handleSaveRule = async (examId: string, ruleId: string) => {
    if (!accessToken) return;
    const edit = ruleEdits[ruleId];
    if (!edit) return;
    const maxMarks = Number(edit.maxMarks);
    const passMarks = Number(edit.passMarks);
    if (!Number.isFinite(maxMarks) || !Number.isFinite(passMarks)) {
      setError('Max marks and pass marks must be valid numbers.');
      return;
    }

    await runAction(async () => {
      await apiRequest(
        `/exams/${examId}/subjects/${ruleId}`,
        { method: 'PATCH', body: JSON.stringify({ maxMarks, passMarks }) },
        accessToken
      );
    }, 'Exam subject rule updated.');
  };

  const handleDeleteRule = async (examId: string, ruleId: string) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/exams/${examId}/subjects/${ruleId}`, { method: 'DELETE' }, accessToken);
    }, 'Exam subject rule removed.');
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading exams...</h3>
      </section>
    );
  }

  if (!meta) {
    return (
      <section className="panel">
        <div className="error">No exam data available.</div>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Exams</p>
          <h3>{stats.total}</h3>
          <span className="muted">School-wide by academic year</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Published</p>
          <h3>{stats.published}</h3>
          <span className="muted">Live for students</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Draft</p>
          <h3>{stats.draft}</h3>
          <span className="muted">Preparation stage</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Subject rules</p>
          <h3>{stats.rules}</h3>
          <span className="muted">Max/pass definitions</span>
        </div>
      </section>

      {error ? <div className="error">{error}</div> : null}
      {success ? <div className="hint">{success}</div> : null}

      {canManage ? (
        <section className="panel">
          <div className="panel-head">
            <h4>Exam scheme (one per academic year)</h4>
            <span className="pill">School-wide setup</span>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Academic year</span>
              <select
                className="select"
                value={schemeForm.academicYearId}
                onChange={(event) => setSchemeForm((prev) => ({ ...prev, academicYearId: event.target.value }))}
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
              <span>Mode</span>
              <select
                className="select"
                value={schemeForm.mode}
                onChange={(event) => setSchemeForm((prev) => ({ ...prev, mode: event.target.value as ExamSchemeMode }))}
              >
                <option value="FIVE_EXAMS">5 exams (10/10/20/10/50)</option>
                <option value="FOUR_EXAMS">4 exams (custom total 100)</option>
              </select>
            </label>
          </div>

          {schemeForm.mode === 'FOUR_EXAMS' ? (
            <div className="form-grid four">
              <label className="field">
                <span>Exam 1 weight</span>
                <input
                  className="input"
                  type="number"
                  value={schemeForm.exam1Weight}
                  onChange={(event) => setSchemeForm((prev) => ({ ...prev, exam1Weight: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Exam 2 weight</span>
                <input
                  className="input"
                  type="number"
                  value={schemeForm.exam2Weight}
                  onChange={(event) => setSchemeForm((prev) => ({ ...prev, exam2Weight: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Exam 3 weight</span>
                <input
                  className="input"
                  type="number"
                  value={schemeForm.exam3Weight}
                  onChange={(event) => setSchemeForm((prev) => ({ ...prev, exam3Weight: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Exam 4 weight</span>
                <input
                  className="input"
                  type="number"
                  value={schemeForm.exam4Weight}
                  onChange={(event) => setSchemeForm((prev) => ({ ...prev, exam4Weight: event.target.value }))}
                />
              </label>
            </div>
          ) : null}

          <div className="form-actions">
            <button className="primary-button compact" type="button" onClick={handleSaveScheme} disabled={saving}>
              Save scheme
            </button>
          </div>

          <div className="table">
            {meta.schemes.map((scheme) => (
              <div key={scheme.id} className="table-row compact">
                <div>
                  <strong>{scheme.academicYear.name}</strong>
                  <div className="muted">{scheme.mode === 'FIVE_EXAMS' ? '5 exams' : '4 exams'}</div>
                </div>
                <div className="muted">
                  {scheme.allowedTypes.map((type) => meta.examTypeLabels[type]).join(', ')}
                </div>
                <div className="muted">Configured</div>
              </div>
            ))}
            {meta.schemes.length === 0 ? <div className="muted">No exam scheme configured yet.</div> : null}
          </div>
        </section>
      ) : null}

      {canManage ? (
        <section className="panel">
          <div className="panel-head">
            <h4>{editingExamId ? 'Edit exam' : 'Create exam'}</h4>
            <span className="pill">No duplicate type per academic year</span>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Academic year</span>
              <select
                className="select"
                value={examForm.academicYearId}
                onChange={(event) => setExamForm((prev) => ({ ...prev, academicYearId: event.target.value }))}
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
              <span>Exam type</span>
              <select
                className="select"
                value={examForm.examType}
                onChange={(event) => setExamForm((prev) => ({ ...prev, examType: event.target.value as ExamType }))}
                disabled={!activeScheme}
              >
                <option value="">{activeScheme ? 'Select type' : 'Configure scheme first'}</option>
                {availableExamTypes.map((type) => (
                  <option key={type} value={type}>
                    {meta.examTypeLabels[type]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Exam name (optional)</span>
              <input
                className="input"
                value={examForm.name}
                onChange={(event) => setExamForm((prev) => ({ ...prev, name: event.target.value }))}
                placeholder={examForm.examType ? meta.examTypeLabels[examForm.examType] : 'Auto from type'}
              />
            </label>
            <label className="field">
              <span>Starts at</span>
              <input
                className="input"
                type="datetime-local"
                value={examForm.startsAt}
                onChange={(event) => setExamForm((prev) => ({ ...prev, startsAt: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Ends at</span>
              <input
                className="input"
                type="datetime-local"
                value={examForm.endsAt}
                onChange={(event) => setExamForm((prev) => ({ ...prev, endsAt: event.target.value }))}
              />
            </label>
          </div>
          <div className="form-actions">
            <button className="primary-button compact" type="button" onClick={handleCreateOrUpdateExam} disabled={saving}>
              {editingExamId ? 'Save exam' : 'Create exam'}
            </button>
            {editingExamId ? (
              <button className="ghost-button" type="button" onClick={resetExamForm}>
                Cancel
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h4>Exam management</h4>
          <span className="pill">{canManage ? 'Manage' : 'Read only'}</span>
        </div>

        <div className="table">
          {meta.exams.map((exam) => (
            <div key={exam.id} className="table-row simple">
              <div>
                <strong>{exam.name}</strong>
                <div className="muted">
                  {exam.academicYear.name} - {exam.examTypeLabel ?? '-'} - {exam.weightPercent ?? '-'}%
                </div>
              </div>
              <div className="muted">
                {formatDate(exam.startsAt)} to {formatDate(exam.endsAt)}
              </div>
              <div>
                <span className={exam.status === 'PUBLISHED' ? 'status active' : 'status'}>{exam.status}</span>
              </div>
              {canManage ? (
                <div className="row-actions">
                  <button className="ghost-button" type="button" onClick={() => handleEditExam(exam)} disabled={saving}>
                    Edit
                  </button>
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() =>
                      handleStatusChange(
                        exam.id,
                        exam.status === 'DRAFT' ? 'PUBLISHED' : exam.status === 'PUBLISHED' ? 'CLOSED' : 'DRAFT'
                      )
                    }
                    disabled={saving}
                  >
                    {exam.status === 'DRAFT' ? 'Publish' : exam.status === 'PUBLISHED' ? 'Close' : 'Reopen'}
                  </button>
                  <button
                    className="ghost-button danger"
                    type="button"
                    onClick={() => handleDeleteExam(exam.id)}
                    disabled={saving}
                  >
                    Delete
                  </button>
                </div>
              ) : (
                <div className="muted">View only</div>
              )}

              <div className="panel" style={{ marginTop: '0.75rem' }}>
                <div className="panel-head">
                  <h4>Subject rules</h4>
                  <span className="pill">{exam.subjects.length}</span>
                </div>

                {canManage ? (
                  <div className="form-grid three">
                    <label className="field">
                      <span>Subject</span>
                      <select
                        className="select"
                        value={subjectForms[exam.id]?.subjectId ?? ''}
                        onChange={(event) =>
                          setSubjectForms((prev) => ({
                            ...prev,
                            [exam.id]: {
                              ...prev[exam.id],
                              subjectId: event.target.value,
                              maxMarks: prev[exam.id]?.maxMarks ?? '',
                              passMarks: prev[exam.id]?.passMarks ?? '',
                            },
                          }))
                        }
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
                      <span>Max marks</span>
                      <input
                        className="input"
                        type="number"
                        min="1"
                        value={subjectForms[exam.id]?.maxMarks ?? ''}
                        onChange={(event) =>
                          setSubjectForms((prev) => ({
                            ...prev,
                            [exam.id]: {
                              ...prev[exam.id],
                              subjectId: prev[exam.id]?.subjectId ?? '',
                              maxMarks: event.target.value,
                              passMarks: prev[exam.id]?.passMarks ?? '',
                            },
                          }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Pass marks</span>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        value={subjectForms[exam.id]?.passMarks ?? ''}
                        onChange={(event) =>
                          setSubjectForms((prev) => ({
                            ...prev,
                            [exam.id]: {
                              ...prev[exam.id],
                              subjectId: prev[exam.id]?.subjectId ?? '',
                              maxMarks: prev[exam.id]?.maxMarks ?? '',
                              passMarks: event.target.value,
                            },
                          }))
                        }
                      />
                    </label>
                    <div className="form-row-actions">
                      <button className="primary-button compact" type="button" onClick={() => handleAddRule(exam.id)} disabled={saving}>
                        Add rule
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="table">
                  {exam.subjects.map((rule) => (
                    <div key={rule.id} className="table-row compact">
                      <div>
                        <strong>
                          {rule.subject.name} ({rule.subject.code})
                        </strong>
                        <div className="muted">{rule._count?.results ?? 0} results</div>
                      </div>
                      <div className="muted">Max: {rule.maxMarks}</div>
                      <div className="muted">Pass: {rule.passMarks}</div>
                      {canManage ? (
                        <div className="row-actions">
                          <label className="field" style={{ minWidth: 90 }}>
                            <input
                              className="input"
                              type="number"
                              min="1"
                              value={ruleEdits[rule.id]?.maxMarks ?? String(rule.maxMarks)}
                              onChange={(event) =>
                                setRuleEdits((prev) => ({
                                  ...prev,
                                  [rule.id]: {
                                    maxMarks: event.target.value,
                                    passMarks: prev[rule.id]?.passMarks ?? String(rule.passMarks),
                                  },
                                }))
                              }
                            />
                          </label>
                          <label className="field" style={{ minWidth: 90 }}>
                            <input
                              className="input"
                              type="number"
                              min="0"
                              value={ruleEdits[rule.id]?.passMarks ?? String(rule.passMarks)}
                              onChange={(event) =>
                                setRuleEdits((prev) => ({
                                  ...prev,
                                  [rule.id]: {
                                    maxMarks: prev[rule.id]?.maxMarks ?? String(rule.maxMarks),
                                    passMarks: event.target.value,
                                  },
                                }))
                              }
                            />
                          </label>
                          <button
                            className="ghost-button"
                            type="button"
                            onClick={() => handleSaveRule(exam.id, rule.id)}
                            disabled={saving}
                          >
                            Save
                          </button>
                          <button
                            className="ghost-button danger"
                            type="button"
                            onClick={() => handleDeleteRule(exam.id, rule.id)}
                            disabled={saving}
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <div className="muted">View only</div>
                      )}
                    </div>
                  ))}
                  {exam.subjects.length === 0 ? <div className="muted">No subject rules yet.</div> : null}
                </div>
              </div>
            </div>
          ))}
          {meta.exams.length === 0 ? <div className="muted">No exams yet.</div> : null}
        </div>
      </section>
    </div>
  );
}
