import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type Branch = {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
};

type Admission = {
  id: string;
  firstName: string;
  lastName: string;
  status: 'APPLIED' | 'REVIEWING' | 'APPROVED' | 'REJECTED';
  appliedAt: string;
};

type BranchResponse = { branches: Branch[] };
type AdmissionResponse = { admissions: Admission[] };

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function SchoolOverview() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [branches, setBranches] = useState<Branch[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [branchData, admissionData] = await Promise.all([
          apiRequest<BranchResponse>('/branches', {}, accessToken),
          apiRequest<AdmissionResponse>('/admissions', {}, accessToken),
        ]);
        setBranches(branchData.branches);
        setAdmissions(admissionData.admissions);
      } catch (err) {
        const apiError = err as ApiError;
        setError(apiError.message ?? 'Failed to load school overview');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [accessToken]);

  const stats = useMemo(() => {
    const activeBranches = branches.filter((branch) => branch.isActive).length;
    const pendingAdmissions = admissions.filter((item) => item.status === 'APPLIED' || item.status === 'REVIEWING');
    const approvedAdmissions = admissions.filter((item) => item.status === 'APPROVED');
    return {
      totalBranches: branches.length,
      activeBranches,
      totalAdmissions: admissions.length,
      pendingAdmissions: pendingAdmissions.length,
      approvedAdmissions: approvedAdmissions.length,
    };
  }, [branches, admissions]);

  const admissionChart = useMemo(() => {
    const counts = {
      Applied: admissions.filter((item) => item.status === 'APPLIED').length,
      Reviewing: admissions.filter((item) => item.status === 'REVIEWING').length,
      Approved: admissions.filter((item) => item.status === 'APPROVED').length,
      Rejected: admissions.filter((item) => item.status === 'REJECTED').length,
    };
    const max = Math.max(1, ...Object.values(counts));
    return { counts, max };
  }, [admissions]);

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading school overview...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      {error ? <div className="error">{error}</div> : null}

      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Branches</p>
          <h3>{stats.totalBranches}</h3>
          <span className="muted">{stats.activeBranches} active</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Admissions</p>
          <h3>{stats.totalAdmissions}</h3>
          <span className="muted">{stats.pendingAdmissions} pending</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Approved</p>
          <h3>{stats.approvedAdmissions}</h3>
          <span className="muted">Ready for enrollment</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Active term</p>
          <h3>Term 2</h3>
          <span className="muted">Mid-year session</span>
        </div>
      </section>

      <section className="panel-grid">
        <div className="panel">
          <div className="panel-head">
            <h4>Admissions pipeline</h4>
            <span className="pill">This term</span>
          </div>
          <div className="chart">
            {Object.entries(admissionChart.counts).map(([label, value]) => (
              <div key={label} className="chart-row">
                <span className="muted">{label}</span>
                <div className="chart-bar">
                  <div className="chart-fill" style={{ width: `${(value / admissionChart.max) * 100}%` }} />
                </div>
                <span className="pill">{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h4>Recent admissions</h4>
            <span className="pill">Latest</span>
          </div>
          <ul className="list">
            {admissions.slice(0, 4).map((item) => (
              <li key={item.id}>
                <span>{item.firstName} {item.lastName}</span>
                <span className="muted">{formatDate(item.appliedAt)} - {item.status}</span>
              </li>
            ))}
            {admissions.length === 0 ? <li className="muted">No admissions yet.</li> : null}
          </ul>
        </div>
      </section>
    </div>
  );
}
