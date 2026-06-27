import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type AdmissionStatus = 'APPLIED' | 'REVIEWING' | 'APPROVED' | 'REJECTED';
type Gender = 'MALE' | 'FEMALE' | 'OTHER' | 'UNKNOWN';

type BranchOption = {
  id: string;
  name: string;
  code: string;
};

type Admission = {
  id: string;
  branchId: string;
  firstName: string;
  lastName: string;
  gender: Gender;
  previousSchool?: string | null;
  status: AdmissionStatus;
  appliedAt: string;
};

type AdmissionResponse = { admissions: Admission[] };

const statusOrder: AdmissionStatus[] = ['APPLIED', 'REVIEWING', 'APPROVED', 'REJECTED'];

const statusClass = (status: AdmissionStatus) => {
  if (status === 'APPROVED') return 'status active';
  if (status === 'REJECTED') return 'status inactive';
  return 'status';
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function SchoolAdmissionsPage({
  selectedBranchId,
  branches,
}: {
  selectedBranchId: string | null;
  branches: BranchOption[];
}) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    gender: 'UNKNOWN' as Gender,
    previousSchool: '',
    branchId: selectedBranchId ?? branches[0]?.id ?? '',
  });

  useEffect(() => {
    if (!form.branchId && selectedBranchId) {
      setForm((prev) => ({ ...prev, branchId: selectedBranchId }));
    }
  }, [selectedBranchId, form.branchId]);

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
      const data = await apiRequest<AdmissionResponse>(`/admissions${query}`, {}, accessToken);
      setAdmissions(data.admissions);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load admissions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken, selectedBranchId]);

  const stats = useMemo(() => {
    const pending = admissions.filter((item) => item.status === 'APPLIED' || item.status === 'REVIEWING').length;
    const approved = admissions.filter((item) => item.status === 'APPROVED').length;
    const rejected = admissions.filter((item) => item.status === 'REJECTED').length;
    return { total: admissions.length, pending, approved, rejected };
  }, [admissions]);

  const handleCreate = async () => {
    if (!accessToken) return;
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setError('First name and last name are required.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(
        '/admissions',
        {
          method: 'POST',
          body: JSON.stringify({
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            gender: form.gender,
            previousSchool: form.previousSchool.trim() || undefined,
            branchId: form.branchId || selectedBranchId || undefined,
          }),
        },
        accessToken
      );
      setForm((prev) => ({ ...prev, firstName: '', lastName: '', previousSchool: '' }));
      setSuccess('Admission application created.');
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to create admission');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (admissionId: string, status: AdmissionStatus) => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest(
        `/admissions/${admissionId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            reviewedAt: status === 'APPLIED' ? undefined : new Date().toISOString(),
          }),
        },
        accessToken
      );
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update admission status');
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading admissions...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Applications</p>
          <h3>{stats.total}</h3>
          <span className="muted">Current scope</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Pending</p>
          <h3>{stats.pending}</h3>
          <span className="muted">Applied + reviewing</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Approved</p>
          <h3>{stats.approved}</h3>
          <span className="muted">Ready for enrollment</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Rejected</p>
          <h3>{stats.rejected}</h3>
          <span className="muted">Closed applications</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Admission management</h4>
          <span className="pill">School Admin</span>
        </div>

        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-section">
          <div className="form-section-title">Add application</div>
          <div className="form-grid">
            <label className="field">
              <span>First name</span>
              <input
                className="input"
                value={form.firstName}
                onChange={(event) => setForm((prev) => ({ ...prev, firstName: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Last name</span>
              <input
                className="input"
                value={form.lastName}
                onChange={(event) => setForm((prev) => ({ ...prev, lastName: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Gender</span>
              <select
                className="select"
                value={form.gender}
                onChange={(event) => setForm((prev) => ({ ...prev, gender: event.target.value as Gender }))}
              >
                <option value="UNKNOWN">Unknown</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="field">
              <span>Branch</span>
              <select
                className="select"
                value={form.branchId}
                onChange={(event) => setForm((prev) => ({ ...prev, branchId: event.target.value }))}
              >
                <option value="">Use active branch</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Previous school</span>
              <input
                className="input"
                value={form.previousSchool}
                onChange={(event) => setForm((prev) => ({ ...prev, previousSchool: event.target.value }))}
              />
            </label>
          </div>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleCreate} disabled={saving}>
              {saving ? 'Creating...' : 'Create application'}
            </button>
          </div>
        </div>

        <div className="table">
          {admissions.map((admission) => {
            const branchLabel = branches.find((branch) => branch.id === admission.branchId)?.name ?? 'Branch';
            return (
              <div key={admission.id} className="table-row compact">
                <div>
                  <strong>
                    {admission.firstName} {admission.lastName}
                  </strong>
                  <div className="muted">
                    {branchLabel} - {formatDate(admission.appliedAt)}
                  </div>
                </div>
                <div className="muted">{admission.previousSchool || '-'}</div>
                <div>
                  <span className={statusClass(admission.status)}>{admission.status}</span>
                </div>
                <div className="row-actions">
                  <select
                    className="select"
                    value={admission.status}
                    onChange={(event) => handleStatusChange(admission.id, event.target.value as AdmissionStatus)}
                  >
                    {statusOrder.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
          {admissions.length === 0 ? <div className="muted">No admissions yet.</div> : null}
        </div>
      </section>
    </div>
  );
}
