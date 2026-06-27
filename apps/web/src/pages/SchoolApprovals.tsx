import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type ApprovalPayload = {
  approvals: {
    pendingAdmissions: {
      id: string;
      firstName: string;
      lastName: string;
      status: 'APPLIED' | 'REVIEWING';
      appliedAt: string;
      branch: { id: string; name: string; code: string };
    }[];
    overdueInvoices: {
      id: string;
      dueDate: string;
      status: 'ISSUED' | 'PARTIAL';
      total: string | number;
      student: { id: string; admissionNo: string; firstName: string; lastName: string };
      branch: { id: string; name: string; code: string };
    }[];
    inactiveBranches: { id: string; name: string; code: string; updatedAt: string }[];
    invitedStaff: {
      id: string;
      role: 'BRANCH_ADMIN' | 'ADMISSION' | 'ACCOUNTANT' | 'TEACHER';
      branch: { id: string; name: string; code: string } | null;
      user: { id: string; firstName: string; lastName: string; email: string; status: 'INVITED' };
    }[];
    counters: {
      pendingAdmissions: number;
      overdueInvoices: number;
      inactiveBranches: number;
      invitedStaff: number;
    };
  };
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const formatMoney = (value: string | number) =>
  Number(value).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

export function SchoolApprovalsPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [data, setData] = useState<ApprovalPayload['approvals'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
      const response = await apiRequest<ApprovalPayload>(`/tenants/me/approvals${query}`, {}, accessToken);
      setData(response.approvals);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load approvals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken, selectedBranchId]);

  const counters = useMemo(
    () =>
      data?.counters ?? {
        pendingAdmissions: 0,
        overdueInvoices: 0,
        inactiveBranches: 0,
        invitedStaff: 0,
      },
    [data]
  );

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading approvals...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Pending admissions</p>
          <h3>{counters.pendingAdmissions}</h3>
          <span className="muted">Awaiting admission team action</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Overdue invoices</p>
          <h3>{counters.overdueInvoices}</h3>
          <span className="muted">Past due finance items</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Inactive branches</p>
          <h3>{counters.inactiveBranches}</h3>
          <span className="muted">Branch operations risk</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Invited staff</p>
          <h3>{counters.invitedStaff}</h3>
          <span className="muted">Activation pending</span>
        </div>
      </section>

      {error ? <div className="error">{error}</div> : null}

      <section className="panel-grid">
        <section className="panel">
          <div className="panel-head">
            <h4>Admission backlog</h4>
            <span className="pill">Monitoring</span>
          </div>
          <ul className="list">
            {(data?.pendingAdmissions ?? []).slice(0, 8).map((item) => (
              <li key={item.id}>
                <span>
                  {item.firstName} {item.lastName} - {item.status}
                </span>
                <span className="muted">
                  {item.branch.name} - {formatDate(item.appliedAt)}
                </span>
              </li>
            ))}
            {(data?.pendingAdmissions ?? []).length === 0 ? <li className="muted">No pending admissions.</li> : null}
          </ul>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h4>Overdue invoices</h4>
            <span className="pill">Finance risk</span>
          </div>
          <ul className="list">
            {(data?.overdueInvoices ?? []).slice(0, 8).map((item) => (
              <li key={item.id}>
                <span>
                  {item.student.admissionNo} - {item.student.firstName} {item.student.lastName}
                </span>
                <span className="muted">
                  {formatMoney(item.total)} - due {formatDate(item.dueDate)}
                </span>
              </li>
            ))}
            {(data?.overdueInvoices ?? []).length === 0 ? <li className="muted">No overdue invoices.</li> : null}
          </ul>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h4>Inactive branches</h4>
            <span className="pill">Branch health</span>
          </div>
          <ul className="list">
            {(data?.inactiveBranches ?? []).slice(0, 8).map((item) => (
              <li key={item.id}>
                <span>
                  {item.name} ({item.code})
                </span>
                <span className="muted">Updated {formatDate(item.updatedAt)}</span>
              </li>
            ))}
            {(data?.inactiveBranches ?? []).length === 0 ? <li className="muted">No inactive branches.</li> : null}
          </ul>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h4>Pending staff activation</h4>
            <span className="pill">Account setup</span>
          </div>
          <ul className="list">
            {(data?.invitedStaff ?? []).slice(0, 8).map((item) => (
              <li key={item.id}>
                <span>
                  {item.user.firstName} {item.user.lastName} - {item.role.replace('_', ' ')}
                </span>
                <span className="muted">{item.branch?.name ?? 'No branch'}</span>
              </li>
            ))}
            {(data?.invitedStaff ?? []).length === 0 ? <li className="muted">No invited staff pending.</li> : null}
          </ul>
        </section>
      </section>
    </div>
  );
}
