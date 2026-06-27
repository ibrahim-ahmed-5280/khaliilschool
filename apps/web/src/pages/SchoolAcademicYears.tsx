import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type AcademicYear = {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  isCurrent: boolean;
};

type AcademicYearResponse = { years: AcademicYear[] };

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function SchoolAcademicYearsPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState({
    name: '',
    startsAt: '',
    endsAt: '',
    isCurrent: false,
  });

  const [editing, setEditing] = useState<AcademicYear | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    startsAt: '',
    endsAt: '',
    isCurrent: false,
  });

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<AcademicYearResponse>('/tenants/me/academic-years', {}, accessToken);
      setYears(data.years);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load academic years');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken]);

  const stats = useMemo(() => {
    const current = years.find((year) => year.isCurrent) ?? null;
    return {
      total: years.length,
      currentName: current?.name ?? '-',
      startsAt: current?.startsAt ?? '',
      endsAt: current?.endsAt ?? '',
    };
  }, [years]);

  const toIsoDateTime = (value: string) => {
    if (!value) return '';
    return new Date(`${value}T00:00:00.000Z`).toISOString();
  };

  const toDateInput = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
  };

  const handleCreate = async () => {
    if (!accessToken) return;
    if (!createForm.name.trim() || !createForm.startsAt || !createForm.endsAt) {
      setError('Name, start date, and end date are required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(
        '/tenants/me/academic-years',
        {
          method: 'POST',
          body: JSON.stringify({
            name: createForm.name.trim(),
            startsAt: toIsoDateTime(createForm.startsAt),
            endsAt: toIsoDateTime(createForm.endsAt),
            isCurrent: createForm.isCurrent,
          }),
        },
        accessToken
      );
      setCreateForm({ name: '', startsAt: '', endsAt: '', isCurrent: false });
      setSuccess('Academic year created.');
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to create academic year');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (year: AcademicYear) => {
    setEditing(year);
    setEditForm({
      name: year.name,
      startsAt: toDateInput(year.startsAt),
      endsAt: toDateInput(year.endsAt),
      isCurrent: year.isCurrent,
    });
  };

  const handleUpdate = async () => {
    if (!accessToken || !editing) return;
    if (!editForm.name.trim() || !editForm.startsAt || !editForm.endsAt) {
      setError('Name, start date, and end date are required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(
        `/tenants/me/academic-years/${editing.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editForm.name.trim(),
            startsAt: toIsoDateTime(editForm.startsAt),
            endsAt: toIsoDateTime(editForm.endsAt),
            isCurrent: editForm.isCurrent,
          }),
        },
        accessToken
      );
      setEditing(null);
      setSuccess('Academic year updated.');
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update academic year');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading academic years...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Academic years</p>
          <h3>{stats.total}</h3>
          <span className="muted">Configured years</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Current year</p>
          <h3>{stats.currentName}</h3>
          <span className="muted">Active for operations</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Starts</p>
          <h3>{stats.startsAt ? formatDate(stats.startsAt) : '-'}</h3>
          <span className="muted">Current year start</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Ends</p>
          <h3>{stats.endsAt ? formatDate(stats.endsAt) : '-'}</h3>
          <span className="muted">Current year end</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Academic year setup</h4>
          <span className="pill">School Admin</span>
        </div>
        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-section">
          <div className="form-section-title">Create academic year</div>
          <div className="form-grid three">
            <label className="field">
              <span>Year name</span>
              <input
                className="input"
                placeholder="2026/2027"
                value={createForm.name}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, name: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Start date</span>
              <input
                className="input"
                type="date"
                value={createForm.startsAt}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, startsAt: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>End date</span>
              <input
                className="input"
                type="date"
                value={createForm.endsAt}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, endsAt: event.target.value }))}
              />
            </label>
          </div>
          <label className="field" style={{ marginTop: '8px' }}>
            <span>
              <input
                type="checkbox"
                checked={createForm.isCurrent}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, isCurrent: event.target.checked }))}
              />{' '}
              Set as current academic year
            </span>
          </label>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleCreate} disabled={saving}>
              {saving ? 'Creating...' : 'Create year'}
            </button>
          </div>
        </div>

        {editing ? (
          <div className="form-section">
            <div className="form-section-title">Edit academic year</div>
            <div className="form-grid three">
              <label className="field">
                <span>Year name</span>
                <input
                  className="input"
                  value={editForm.name}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, name: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Start date</span>
                <input
                  className="input"
                  type="date"
                  value={editForm.startsAt}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, startsAt: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>End date</span>
                <input
                  className="input"
                  type="date"
                  value={editForm.endsAt}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, endsAt: event.target.value }))}
                />
              </label>
            </div>
            <label className="field" style={{ marginTop: '8px' }}>
              <span>
                <input
                  type="checkbox"
                  checked={editForm.isCurrent}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, isCurrent: event.target.checked }))}
                />{' '}
                Set as current academic year
              </span>
            </label>
            <div className="form-actions">
              <button className="primary-button" type="button" onClick={handleUpdate} disabled={saving}>
                {saving ? 'Saving...' : 'Save changes'}
              </button>
              <button className="ghost-button" type="button" onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="table">
          {years.map((year) => (
            <div key={year.id} className="table-row compact">
              <div>
                <strong>{year.name}</strong>
                <div className="muted">
                  {formatDate(year.startsAt)} - {formatDate(year.endsAt)}
                </div>
              </div>
              <div className="muted">{year.isCurrent ? 'Current' : 'Archived'}</div>
              <div>
                <span className={year.isCurrent ? 'status active' : 'status'}>{year.isCurrent ? 'ACTIVE' : 'IDLE'}</span>
              </div>
              <div className="row-actions">
                <button className="ghost-button" type="button" onClick={() => startEdit(year)}>
                  Edit
                </button>
              </div>
            </div>
          ))}
          {years.length === 0 ? <div className="muted">No academic years yet.</div> : null}
        </div>
      </section>
    </div>
  );
}
