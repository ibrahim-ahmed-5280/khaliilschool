import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, FileDown, CalendarRange, Wallet } from 'lucide-react';
import { API_URL, apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type BranchSummaryResponse = {
  summary: {
    branch: { id: string; name: string; code: string; isActive: boolean };
    academics: {
      classes: number;
      subjects: number;
      teachers: number;
      assignments: number;
      periods: number;
      timetableEntries: number;
    };
    admissions: {
      APPLIED: number;
      REVIEWING: number;
      APPROVED: number;
      REJECTED: number;
    };
    exams: {
      DRAFT: number;
      PUBLISHED: number;
      CLOSED: number;
    };
    finance: {
      invoicedTotal: number;
      collectedTotal: number;
      outstandingTotal: number;
      paymentsCount: number;
      overdueInvoices: number;
    };
  };
};

type BranchActivityResponse = {
  activity: {
    admissions: {
      id: string;
      firstName: string;
      lastName: string;
      status: string;
      appliedAt: string;
    }[];
    payments: {
      id: string;
      amount: string | number;
      method: string;
      paidAt: string;
      invoice: { id: string; student: { admissionNo: string; firstName: string; lastName: string } };
    }[];
    timetableEntries: {
      id: string;
      weekday: string;
      classRoom: { name: string };
      subject: { name: string; code: string };
      teacher: { firstName: string; lastName: string };
      period: { name: string; startsAt: string; endsAt: string };
      academicYear: { name: string };
    }[];
    assignments: {
      id: string;
      teacher: { firstName: string; lastName: string };
      subject: { name: string; code: string };
      classRoom: { name: string };
      academicYear: { name: string };
      createdAt: string;
    }[];
    exams: {
      id: string;
      name: string;
      status: string;
      startsAt: string | null;
      academicYear: { name: string };
      createdAt: string;
    }[];
  };
};

const toNumber = (value: string | number) => (typeof value === 'number' ? value : Number(value || 0));
const formatMoney = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function BranchReportsPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [summary, setSummary] = useState<BranchSummaryResponse['summary'] | null>(null);
  const [activity, setActivity] = useState<BranchActivityResponse['activity'] | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
        const [summaryData, activityData] = await Promise.all([
          apiRequest<BranchSummaryResponse>(`/branches/reports/summary${query}`, {}, accessToken),
          apiRequest<BranchActivityResponse>(`/branches/reports/activity${query}`, {}, accessToken),
        ]);
        setSummary(summaryData.summary);
        setActivity(activityData.activity);
      } catch (err) {
        const apiError = err as ApiError;
        setError(apiError.message ?? 'Failed to load branch reports');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [accessToken, selectedBranchId]);

  const admissionTotal = useMemo(() => {
    if (!summary) return 0;
    return (
      summary.admissions.APPLIED +
      summary.admissions.REVIEWING +
      summary.admissions.APPROVED +
      summary.admissions.REJECTED
    );
  }, [summary]);

  const examTotal = useMemo(() => {
    if (!summary) return 0;
    return summary.exams.DRAFT + summary.exams.PUBLISHED + summary.exams.CLOSED;
  }, [summary]);

  const exportOptions: Array<{ type: 'timetable' | 'admissions' | 'finance'; label: string; icon: JSX.Element }> = [
    { type: 'timetable', label: 'Timetable CSV', icon: <CalendarRange size={18} /> },
    { type: 'admissions', label: 'Admissions CSV', icon: <ClipboardCheck size={18} /> },
    { type: 'finance', label: 'Finance CSV', icon: <Wallet size={18} /> },
  ];

  const handleExport = async (type: 'timetable' | 'admissions' | 'finance') => {
    if (!accessToken) return;
    setExporting(type);
    setError(null);
    try {
      const params = new URLSearchParams({ type });
      if (selectedBranchId) params.set('branchId', selectedBranchId);
      const response = await fetch(`${API_URL}/branches/reports/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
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

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading branch reports...</h3>
      </section>
    );
  }

  if (!summary || !activity) {
    return (
      <section className="panel">
        <div className="error">{error ?? 'No branch report data available'}</div>
      </section>
    );
  }

  return (
    <div className="grid">
      {error ? <div className="error">{error}</div> : null}

      <section className="panel">
        <div className="panel-head">
          <h4>Branch report export</h4>
          <span className="pill">{summary.branch.name}</span>
        </div>
        <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
          {exportOptions.map((item) => (
            <button
              key={item.type}
              className="icon-button"
              type="button"
              onClick={() => handleExport(item.type)}
              disabled={Boolean(exporting)}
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
          <p className="eyebrow">Classes</p>
          <h3>{summary.academics.classes}</h3>
          <span className="muted">{summary.academics.assignments} assignments</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Timetable slots</p>
          <h3>{summary.academics.timetableEntries}</h3>
          <span className="muted">{summary.academics.periods} periods configured</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Invoiced</p>
          <h3>{formatMoney(summary.finance.invoicedTotal)}</h3>
          <span className="muted">{summary.finance.overdueInvoices} overdue</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Collected</p>
          <h3>{formatMoney(summary.finance.collectedTotal)}</h3>
          <span className="muted">{summary.finance.paymentsCount} payments</span>
        </div>
      </section>

      <section className="panel-grid">
        <section className="panel">
          <div className="panel-head">
            <h4>Admissions status</h4>
            <span className="pill">{admissionTotal} total</span>
          </div>
          <div className="chart">
            {Object.entries(summary.admissions).map(([status, count]) => (
              <div key={status} className="chart-row">
                <span className="muted">{status}</span>
                <div className="chart-bar">
                  <div
                    className="chart-fill"
                    style={{ width: `${admissionTotal === 0 ? 0 : (count / admissionTotal) * 100}%` }}
                  />
                </div>
                <span className="pill">{count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h4>Exam status</h4>
            <span className="pill">{examTotal} total</span>
          </div>
          <div className="chart">
            {Object.entries(summary.exams).map(([status, count]) => (
              <div key={status} className="chart-row">
                <span className="muted">{status}</span>
                <div className="chart-bar">
                  <div
                    className="chart-fill secondary"
                    style={{ width: `${examTotal === 0 ? 0 : (count / examTotal) * 100}%` }}
                  />
                </div>
                <span className="pill">{count}</span>
              </div>
            ))}
          </div>
        </section>
      </section>

      <section className="panel-grid">
        <section className="panel">
          <div className="panel-head">
            <h4>Recent payments</h4>
            <span className="pill">Finance</span>
          </div>
          <ul className="list">
            {activity.payments.slice(0, 6).map((item) => (
              <li key={item.id}>
                <span>
                  {item.invoice.student.firstName} {item.invoice.student.lastName}
                </span>
                <span className="muted">
                  {formatMoney(toNumber(item.amount))} - {item.method} - {formatDate(item.paidAt)}
                </span>
              </li>
            ))}
            {activity.payments.length === 0 ? <li className="muted">No recent payments.</li> : null}
          </ul>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h4>Recent timetable activity</h4>
            <span className="pill">Academic operations</span>
          </div>
          <ul className="list">
            {activity.timetableEntries.slice(0, 6).map((item) => (
              <li key={item.id}>
                <span>
                  {item.weekday} - {item.classRoom.name} - {item.subject.name}
                </span>
                <span className="muted">
                  {item.period.name} ({item.period.startsAt}-{item.period.endsAt}) - {item.teacher.firstName}{' '}
                  {item.teacher.lastName}
                </span>
              </li>
            ))}
            {activity.timetableEntries.length === 0 ? <li className="muted">No timetable updates yet.</li> : null}
          </ul>
        </section>
      </section>
    </div>
  );
}
