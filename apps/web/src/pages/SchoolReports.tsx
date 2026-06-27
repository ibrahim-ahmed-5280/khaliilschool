import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, FileDown, GraduationCap, Users, Wallet } from 'lucide-react';
import { API_URL, apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type ReportSummary = {
  branches: { total: number; active: number };
  staff: { total: number; active: number; byRole: Record<string, number> };
  students: { total: number };
  parents: { total: number };
  admissions: { applied: number; reviewing: number; approved: number; rejected: number };
  finance: {
    feeItems: number;
    invoicedTotal: number;
    collectedTotal: number;
    outstandingTotal: number;
    paymentsCount: number;
  };
  exams: { total: number; published: number };
  academicYear: {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
  } | null;
};

type SummaryResponse = { summary: ReportSummary };

const formatMoney = (value: number) =>
  value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

export function SchoolReportsPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [summary, setSummary] = useState<ReportSummary | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
        const data = await apiRequest<SummaryResponse>(`/tenants/me/reports/summary${query}`, {}, accessToken);
        setSummary(data.summary);
      } catch (err) {
        const apiError = err as ApiError;
        setError(apiError.message ?? 'Failed to load reports');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [accessToken, selectedBranchId]);

  const stats = useMemo(() => {
    const admissions = summary?.admissions ?? { applied: 0, reviewing: 0, approved: 0, rejected: 0 };
    return {
      currentYear: summary?.academicYear?.name ?? '-',
      activeBranches: summary?.branches.active ?? 0,
      totalBranches: summary?.branches.total ?? 0,
      activeStaff: summary?.staff.active ?? 0,
      totalStaff: summary?.staff.total ?? 0,
      totalStudents: summary?.students.total ?? 0,
      totalParents: summary?.parents.total ?? 0,
      publishedExams: summary?.exams.published ?? 0,
      totalExams: summary?.exams.total ?? 0,
      applied: admissions.applied,
      reviewing: admissions.reviewing,
      approved: admissions.approved,
      rejected: admissions.rejected,
      feeItems: summary?.finance.feeItems ?? 0,
      invoicedTotal: summary?.finance.invoicedTotal ?? 0,
      collectedTotal: summary?.finance.collectedTotal ?? 0,
      outstandingTotal: summary?.finance.outstandingTotal ?? 0,
      paymentsCount: summary?.finance.paymentsCount ?? 0,
    };
  }, [summary]);

  const admissionStatus = [
    { label: 'Applied', count: stats.applied },
    { label: 'Reviewing', count: stats.reviewing },
    { label: 'Approved', count: stats.approved },
    { label: 'Rejected', count: stats.rejected },
  ];
  const maxStatusCount = Math.max(1, ...admissionStatus.map((item) => item.count));

  const handleExport = async (type: 'students' | 'parents' | 'admissions' | 'finance') => {
    if (!accessToken) return;
    setExporting(type);
    setError(null);
    try {
      const params = new URLSearchParams({ type });
      if (selectedBranchId) {
        params.set('branchId', selectedBranchId);
      }
      const response = await fetch(`${API_URL}/tenants/me/reports/export?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || 'Failed to export report');
      }
      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') ?? '';
      const match = disposition.match(/filename=\"?([^"]+)\"?/i);
      const fileName = match?.[1] ?? `${type}-report.csv`;

      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to export report';
      setError(message);
    } finally {
      setExporting(null);
    }
  };

  const exportButtons: Array<{
    type: 'students' | 'parents' | 'admissions' | 'finance';
    label: string;
    icon: JSX.Element;
  }> = [
    { type: 'students', label: 'Students CSV', icon: <GraduationCap size={18} /> },
    { type: 'parents', label: 'Parents CSV', icon: <Users size={18} /> },
    { type: 'admissions', label: 'Admissions CSV', icon: <ClipboardCheck size={18} /> },
    { type: 'finance', label: 'Finance CSV', icon: <Wallet size={18} /> },
  ];

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading reports...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      {error ? <div className="error">{error}</div> : null}

      <section className="panel">
        <div className="panel-head">
          <h4>Export reports</h4>
          <span className="pill">CSV</span>
        </div>
        <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
          {exportButtons.map((item) => (
            <button
              key={item.type}
              className="icon-button"
              type="button"
              onClick={() => handleExport(item.type)}
              disabled={!!exporting}
              title={exporting === item.type ? `Exporting ${item.label}` : item.label}
              aria-label={exporting === item.type ? `Exporting ${item.label}` : item.label}
            >
              {exporting === item.type ? <FileDown size={18} /> : item.icon}
            </button>
          ))}
        </div>
      </section>

      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Academic year</p>
          <h3>{stats.currentYear}</h3>
          <span className="muted">Current year</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Branches</p>
          <h3>{stats.activeBranches}</h3>
          <span className="muted">{stats.totalBranches} total branches</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Staff</p>
          <h3>{stats.activeStaff}</h3>
          <span className="muted">{stats.totalStaff} total staff</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Published exams</p>
          <h3>{stats.publishedExams}</h3>
          <span className="muted">{stats.totalExams} total exams</span>
        </div>
      </section>

      <section className="panel-grid">
        <section className="panel">
          <div className="panel-head">
            <h4>Admission status mix</h4>
            <span className="pill">Admissions</span>
          </div>
          <div className="chart">
            {admissionStatus.map((item) => (
              <div key={item.label} className="chart-row">
                <span className="muted">{item.label}</span>
                <div className="chart-bar">
                  <div className="chart-fill" style={{ width: `${(item.count / maxStatusCount) * 100}%` }} />
                </div>
                <span className="pill">{item.count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h4>School metrics</h4>
            <span className="pill">Summary</span>
          </div>
          <ul className="list">
            <li>
              <span>Students</span>
              <span>{stats.totalStudents}</span>
            </li>
            <li>
              <span>Parents</span>
              <span>{stats.totalParents}</span>
            </li>
            <li>
              <span>Fee items</span>
              <span>{stats.feeItems}</span>
            </li>
            <li>
              <span>Total invoiced</span>
              <span>{formatMoney(stats.invoicedTotal)}</span>
            </li>
            <li>
              <span>Total collected</span>
              <span>{formatMoney(stats.collectedTotal)}</span>
            </li>
            <li>
              <span>Outstanding</span>
              <span>{formatMoney(stats.outstandingTotal)}</span>
            </li>
            <li>
              <span>Payments count</span>
              <span>{stats.paymentsCount}</span>
            </li>
          </ul>
        </section>
      </section>
    </div>
  );
}
