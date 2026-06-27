import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type Weekday = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

type AcademicYear = { id: string; name: string; isCurrent: boolean };
type ClassRoom = { id: string; name: string; roomNumber?: string | null; level: { name: string } };
type Subject = { id: string; name: string; code: string };
type Teacher = { id: string; firstName: string; lastName: string; staffNo?: string | null };
type Period = { id: string; name: string; startsAt: string; endsAt: string; sortOrder: number };

type TimetableEntry = {
  id: string;
  weekday: Weekday;
  classRoom: { id: string; name: string; roomNumber?: string | null; level: { name: string } };
  subject: { id: string; name: string; code: string };
  teacher: { id: string; firstName: string; lastName: string; staffNo?: string | null };
  period: { id: string; name: string; startsAt: string; endsAt: string; sortOrder: number };
  academicYear: { id: string; name: string };
  createdAt: string;
};

type TimetableMetaResponse = {
  branchScopeId: string | null;
  years: AcademicYear[];
  classes: ClassRoom[];
  subjects: Subject[];
  teachers: Teacher[];
  periods: Period[];
  entries: TimetableEntry[];
};

const weekdayOrder: Weekday[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const weekdayLabel: Record<Weekday, string> = {
  MONDAY: 'Monday',
  TUESDAY: 'Tuesday',
  WEDNESDAY: 'Wednesday',
  THURSDAY: 'Thursday',
  FRIDAY: 'Friday',
  SATURDAY: 'Saturday',
  SUNDAY: 'Sunday',
};

const teacherLabel = (teacher?: { firstName: string; lastName: string; staffNo?: string | null }) =>
  teacher ? `${teacher.firstName} ${teacher.lastName}${teacher.staffNo ? ` (${teacher.staffNo})` : ''}` : '-';

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function BranchTimetablePage({ selectedBranchId }: { selectedBranchId: string | null }) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [meta, setMeta] = useState<TimetableMetaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [periodForm, setPeriodForm] = useState({
    name: '',
    startsAt: '',
    endsAt: '',
    sortOrder: '',
  });

  const [entryForm, setEntryForm] = useState({
    classRoomId: '',
    subjectId: '',
    teacherId: '',
    periodId: '',
    weekday: 'MONDAY' as Weekday,
    academicYearId: '',
  });

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
      const data = await apiRequest<TimetableMetaResponse>(`/timetable/meta${query}`, {}, accessToken);
      setMeta(data);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load timetable');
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
    setEntryForm((prev) => ({
      ...prev,
      classRoomId: prev.classRoomId || meta.classes[0]?.id || '',
      subjectId: prev.subjectId || meta.subjects[0]?.id || '',
      teacherId: prev.teacherId || meta.teachers[0]?.id || '',
      periodId: prev.periodId || meta.periods[0]?.id || '',
      academicYearId: prev.academicYearId || defaultYear,
    }));
  }, [meta]);

  const sortedEntries = useMemo(() => {
    if (!meta) return [];
    const weekdayIndex = new Map(weekdayOrder.map((day, index) => [day, index]));
    return [...meta.entries].sort((a, b) => {
      const dayDiff = (weekdayIndex.get(a.weekday) ?? 0) - (weekdayIndex.get(b.weekday) ?? 0);
      if (dayDiff !== 0) return dayDiff;
      return a.period.sortOrder - b.period.sortOrder;
    });
  }, [meta]);

  const stats = useMemo(
    () => ({
      periods: meta?.periods.length ?? 0,
      entries: meta?.entries.length ?? 0,
      classes: meta?.classes.length ?? 0,
      teachers: meta?.teachers.length ?? 0,
    }),
    [meta]
  );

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

  const handleCreatePeriod = async () => {
    if (!accessToken) return;
    if (!periodForm.name.trim() || !periodForm.startsAt || !periodForm.endsAt) {
      setError('Period name, start time, and end time are required.');
      return;
    }
    await runAction(async () => {
      await apiRequest(
        '/timetable/periods',
        {
          method: 'POST',
          body: JSON.stringify({
            branchId: selectedBranchId ?? meta?.branchScopeId ?? undefined,
            name: periodForm.name.trim(),
            startsAt: periodForm.startsAt,
            endsAt: periodForm.endsAt,
            sortOrder: periodForm.sortOrder ? Number(periodForm.sortOrder) : undefined,
          }),
        },
        accessToken
      );
      setPeriodForm({ name: '', startsAt: '', endsAt: '', sortOrder: '' });
    }, 'Period created.');
  };

  const handleCreateEntry = async () => {
    if (!accessToken || !meta) return;
    if (!entryForm.classRoomId || !entryForm.subjectId || !entryForm.teacherId || !entryForm.periodId || !entryForm.academicYearId) {
      setError('Class, subject, teacher, period, and academic year are required.');
      return;
    }

    const classConflict = meta.entries.find(
      (entry) =>
        entry.academicYear.id === entryForm.academicYearId &&
        entry.weekday === entryForm.weekday &&
        entry.period.id === entryForm.periodId &&
        entry.classRoom.id === entryForm.classRoomId
    );
    if (classConflict) {
      setSuccess(null);
      setError('Class already has a lesson in this weekday and period');
      return;
    }

    const teacherConflict = meta.entries.find(
      (entry) =>
        entry.academicYear.id === entryForm.academicYearId &&
        entry.weekday === entryForm.weekday &&
        entry.period.id === entryForm.periodId &&
        entry.teacher.id === entryForm.teacherId
    );
    if (teacherConflict) {
      setSuccess(null);
      setError('Teacher already has a lesson in this weekday and period');
      return;
    }

    const selectedClass = meta.classes.find((item) => item.id === entryForm.classRoomId);
    if (selectedClass?.roomNumber) {
      const roomConflict = meta.entries.find(
        (entry) =>
          entry.academicYear.id === entryForm.academicYearId &&
          entry.weekday === entryForm.weekday &&
          entry.period.id === entryForm.periodId &&
          entry.classRoom.id !== entryForm.classRoomId &&
          entry.classRoom.roomNumber === selectedClass.roomNumber
      );
      if (roomConflict) {
        setSuccess(null);
        setError(
          `Room ${selectedClass.roomNumber} is already used by ${roomConflict.classRoom.name} in this period`
        );
        return;
      }
    }

    await runAction(async () => {
      await apiRequest(
        '/timetable/entries',
        {
          method: 'POST',
          body: JSON.stringify({
            classRoomId: entryForm.classRoomId,
            subjectId: entryForm.subjectId,
            teacherId: entryForm.teacherId,
            periodId: entryForm.periodId,
            weekday: entryForm.weekday,
            academicYearId: entryForm.academicYearId,
          }),
        },
        accessToken
      );
    }, 'Timetable entry created.');
  };

  const handleDeletePeriod = async (periodId: string) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/timetable/periods/${periodId}`, { method: 'DELETE' }, accessToken);
    }, 'Period deleted.');
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!accessToken) return;
    await runAction(async () => {
      await apiRequest(`/timetable/entries/${entryId}`, { method: 'DELETE' }, accessToken);
    }, 'Timetable entry deleted.');
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading timetable...</h3>
      </section>
    );
  }

  if (!meta) {
    return (
      <section className="panel">
        <h3>No timetable data available.</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Periods</p>
          <h3>{stats.periods}</h3>
          <span className="muted">Daily session slots</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Timetable entries</p>
          <h3>{stats.entries}</h3>
          <span className="muted">Scheduled lessons</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Classes</p>
          <h3>{stats.classes}</h3>
          <span className="muted">Branch classes</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Teachers</p>
          <h3>{stats.teachers}</h3>
          <span className="muted">Branch teaching team</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Period setup</h4>
          <span className="pill">Branch Admin</span>
        </div>
        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-section">
          <div className="form-section-title">Create period</div>
          <div className="form-grid three">
            <label className="field">
              <span>Period name</span>
              <input
                className="input"
                value={periodForm.name}
                onChange={(event) => setPeriodForm((prev) => ({ ...prev, name: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Start time</span>
              <input
                className="input"
                type="time"
                value={periodForm.startsAt}
                onChange={(event) => setPeriodForm((prev) => ({ ...prev, startsAt: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>End time</span>
              <input
                className="input"
                type="time"
                value={periodForm.endsAt}
                onChange={(event) => setPeriodForm((prev) => ({ ...prev, endsAt: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Sort order</span>
              <input
                className="input"
                type="number"
                min="1"
                value={periodForm.sortOrder}
                onChange={(event) => setPeriodForm((prev) => ({ ...prev, sortOrder: event.target.value }))}
              />
            </label>
          </div>
          <div className="form-actions">
            <button className="primary-button compact" type="button" onClick={handleCreatePeriod} disabled={saving}>
              Save period
            </button>
          </div>
        </div>

        <div className="table">
          {meta.periods.map((period) => (
            <div key={period.id} className="table-row compact">
              <div>
                <strong>{period.name}</strong>
                <div className="muted">{period.startsAt} - {period.endsAt}</div>
              </div>
              <div className="muted">Order {period.sortOrder}</div>
              <div className="muted">Period</div>
              <div className="row-actions">
                <button className="ghost-button danger" type="button" onClick={() => handleDeletePeriod(period.id)} disabled={saving}>
                  Delete
                </button>
              </div>
            </div>
          ))}
          {meta.periods.length === 0 ? <div className="muted">No periods yet.</div> : null}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Timetable scheduler</h4>
          <span className="pill">Conflict protected</span>
        </div>
        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-section">
          <div className="form-section-title">Create lesson slot</div>
          <div className="form-grid">
            <label className="field">
              <span>Weekday</span>
              <select
                className="select"
                value={entryForm.weekday}
                onChange={(event) => setEntryForm((prev) => ({ ...prev, weekday: event.target.value as Weekday }))}
              >
                {weekdayOrder.map((day) => (
                  <option key={day} value={day}>
                    {weekdayLabel[day]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Period</span>
              <select
                className="select"
                value={entryForm.periodId}
                onChange={(event) => setEntryForm((prev) => ({ ...prev, periodId: event.target.value }))}
              >
                <option value="">Select period</option>
                {meta.periods.map((period) => (
                  <option key={period.id} value={period.id}>
                    {period.name} ({period.startsAt}-{period.endsAt})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Class</span>
              <select
                className="select"
                value={entryForm.classRoomId}
                onChange={(event) => setEntryForm((prev) => ({ ...prev, classRoomId: event.target.value }))}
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
              <span>Subject</span>
              <select
                className="select"
                value={entryForm.subjectId}
                onChange={(event) => setEntryForm((prev) => ({ ...prev, subjectId: event.target.value }))}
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
              <span>Teacher</span>
              <select
                className="select"
                value={entryForm.teacherId}
                onChange={(event) => setEntryForm((prev) => ({ ...prev, teacherId: event.target.value }))}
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
              <span>Academic year</span>
              <select
                className="select"
                value={entryForm.academicYearId}
                onChange={(event) => setEntryForm((prev) => ({ ...prev, academicYearId: event.target.value }))}
              >
                <option value="">Select year</option>
                {meta.years.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleCreateEntry} disabled={saving}>
              Save timetable
            </button>
          </div>
        </div>

        <div className="table">
          {sortedEntries.map((entry) => (
            <div key={entry.id} className="table-row">
              <div>
                <strong>{weekdayLabel[entry.weekday]}</strong>
                <div className="muted">{entry.period.name} ({entry.period.startsAt}-{entry.period.endsAt})</div>
              </div>
              <div className="muted">
                {entry.classRoom.name} - {entry.subject.name}
              </div>
              <div className="muted">{teacherLabel(entry.teacher)}</div>
              <div className="muted">{entry.academicYear.name}</div>
              <div className="row-actions">
                <button className="ghost-button danger" type="button" onClick={() => handleDeleteEntry(entry.id)} disabled={saving}>
                  Delete
                </button>
              </div>
            </div>
          ))}
          {sortedEntries.length === 0 ? <div className="muted">No timetable entries yet.</div> : null}
        </div>
      </section>
    </div>
  );
}
