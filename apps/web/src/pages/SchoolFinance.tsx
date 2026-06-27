import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type FeeFrequency = 'ONE_TIME' | 'MONTHLY' | 'TERM' | 'YEARLY';
type FeeCategory = 'Hoose' | 'Dhexe' | 'Sare';

type FeeItem = {
  id: string;
  name: string;
  amount: string | number;
  frequency: FeeFrequency;
  academicYearId?: string | null;
};

type Invoice = {
  id: string;
  issueDate: string;
  dueDate: string;
  status: 'DRAFT' | 'ISSUED' | 'PARTIAL' | 'PAID' | 'VOID';
  total: string | number;
  student: {
    admissionNo: string;
    firstName: string;
    lastName: string;
  };
  payments: { id: string; amount: string | number; paidAt: string; method: string }[];
};

type Payment = {
  id: string;
  amount: string | number;
  paidAt: string;
  method: string;
  invoice: {
    id: string;
    status: string;
    student: {
      admissionNo: string;
      firstName: string;
      lastName: string;
    };
  };
};

type FeeResponse = { fees: FeeItem[] };
type InvoiceResponse = { invoices: Invoice[] };
type PaymentResponse = { payments: Payment[] };

const feeCategories: FeeCategory[] = ['Hoose', 'Dhexe', 'Sare'];
const toNumber = (value: string | number) => (typeof value === 'number' ? value : Number(value || 0));
const formatMoney = (value: number) =>
  value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const splitFeeName = (name: string): { category: FeeCategory | 'Uncategorized'; title: string } => {
  const match = name.match(/^(Hoose|Dhexe|Sare)\s*-\s*(.+)$/i);
  if (!match) return { category: 'Uncategorized', title: name };
  return {
    category: `${match[1][0].toUpperCase()}${match[1].slice(1).toLowerCase()}` as FeeCategory,
    title: match[2],
  };
};

export function SchoolFinancePage({ selectedBranchId }: { selectedBranchId: string | null }) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [fees, setFees] = useState<FeeItem[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editingFeeId, setEditingFeeId] = useState<string | null>(null);

  const [feeForm, setFeeForm] = useState({
    category: 'Dhexe' as FeeCategory,
    name: '',
    amount: '',
    frequency: 'TERM' as FeeFrequency,
  });

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
      const [feeData, invoiceData, paymentData] = await Promise.all([
        apiRequest<FeeResponse>('/finance/fees', {}, accessToken),
        apiRequest<InvoiceResponse>(`/finance/invoices${query}`, {}, accessToken),
        apiRequest<PaymentResponse>(`/finance/payments${query}`, {}, accessToken),
      ]);
      setFees(feeData.fees);
      setInvoices(invoiceData.invoices);
      setPayments(paymentData.payments);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load finance data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken, selectedBranchId]);

  const stats = useMemo(() => {
    const totalInvoiced = invoices.reduce((sum, item) => sum + toNumber(item.total), 0);
    const totalCollected = payments.reduce((sum, item) => sum + toNumber(item.amount), 0);
    const outstanding = Math.max(0, totalInvoiced - totalCollected);
    const overdue = invoices.filter(
      (invoice) =>
        (invoice.status === 'ISSUED' || invoice.status === 'PARTIAL') && new Date(invoice.dueDate) < new Date()
    ).length;

    return {
      totalInvoiced,
      totalCollected,
      outstanding,
      overdue,
    };
  }, [invoices, payments]);

  const resetFeeForm = () => {
    setFeeForm({ category: 'Dhexe', name: '', amount: '', frequency: 'TERM' });
    setEditingFeeId(null);
  };

  const handleStartEditFee = (fee: FeeItem) => {
    const parsed = splitFeeName(fee.name);
    setFeeForm({
      category: parsed.category === 'Uncategorized' ? 'Dhexe' : parsed.category,
      name: parsed.title,
      amount: String(toNumber(fee.amount)),
      frequency: fee.frequency,
    });
    setEditingFeeId(fee.id);
    setError(null);
    setSuccess(null);
  };

  const handleDeleteFee = async (feeId: string) => {
    if (!accessToken) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/finance/fees/${feeId}`, { method: 'DELETE' }, accessToken);
      if (editingFeeId === feeId) {
        resetFeeForm();
      }
      setSuccess('Fee item deleted.');
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to delete fee item');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitFee = async () => {
    if (!accessToken) return;
    const amount = Number(feeForm.amount);
    if (!feeForm.name.trim()) {
      setError('Fee name is required.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Fee amount must be greater than zero.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        name: `${feeForm.category} - ${feeForm.name.trim()}`,
        amount,
        frequency: feeForm.frequency,
      };
      if (editingFeeId) {
        await apiRequest(
          `/finance/fees/${editingFeeId}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
          accessToken
        );
        setSuccess('Fee item updated.');
      } else {
        await apiRequest(
          '/finance/fees',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
          accessToken
        );
        setSuccess('Fee item created.');
      }
      resetFeeForm();
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to save fee item');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading finance...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Invoiced</p>
          <h3>{formatMoney(stats.totalInvoiced)}</h3>
          <span className="muted">All issued invoices</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Collected</p>
          <h3>{formatMoney(stats.totalCollected)}</h3>
          <span className="muted">Payments received</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Outstanding</p>
          <h3>{formatMoney(stats.outstanding)}</h3>
          <span className="muted">Pending collections</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Overdue invoices</p>
          <h3>{stats.overdue}</h3>
          <span className="muted">Past due date</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Fee catalog</h4>
          <span className="pill">Branch Admin / Accountant</span>
        </div>

        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-section">
          <div className="form-section-title">{editingFeeId ? 'Edit fee item' : 'Create fee item'}</div>
          <div className="form-grid three">
            <label className="field">
              <span>Category</span>
              <select
                className="select"
                value={feeForm.category}
                onChange={(event) => setFeeForm((prev) => ({ ...prev, category: event.target.value as FeeCategory }))}
              >
                {feeCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Fee name</span>
              <input
                className="input"
                value={feeForm.name}
                onChange={(event) => setFeeForm((prev) => ({ ...prev, name: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Amount (USD)</span>
              <input
                className="input"
                type="number"
                min="0"
                step="0.01"
                value={feeForm.amount}
                onChange={(event) => setFeeForm((prev) => ({ ...prev, amount: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Frequency</span>
              <select
                className="select"
                value={feeForm.frequency}
                onChange={(event) => setFeeForm((prev) => ({ ...prev, frequency: event.target.value as FeeFrequency }))}
              >
                <option value="ONE_TIME">One time</option>
                <option value="MONTHLY">Monthly</option>
                <option value="TERM">Term</option>
                <option value="YEARLY">Yearly</option>
              </select>
            </label>
          </div>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleSubmitFee} disabled={saving}>
              {saving ? 'Saving...' : editingFeeId ? 'Save changes' : 'Create fee'}
            </button>
            {editingFeeId ? (
              <button className="ghost-button" type="button" onClick={resetFeeForm} disabled={saving}>
                Cancel
              </button>
            ) : null}
          </div>
        </div>

        <div className="table">
          {fees.map((fee) => {
            const parsed = splitFeeName(fee.name);
            return (
              <div key={fee.id} className="table-row">
                <div>
                  <strong>{parsed.title}</strong>
                  <div className="muted">{fee.frequency.replace('_', ' ')}</div>
                </div>
                <div>{formatMoney(toNumber(fee.amount))}</div>
                <div className="muted">{parsed.category}</div>
                <div className="muted">Fee item</div>
                <div className="row-actions">
                  <button className="ghost-button" type="button" onClick={() => handleStartEditFee(fee)} disabled={saving}>
                    Edit
                  </button>
                  <button
                    className="ghost-button danger"
                    type="button"
                    onClick={() => handleDeleteFee(fee.id)}
                    disabled={saving}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
          {fees.length === 0 ? <div className="muted">No fee items yet.</div> : null}
        </div>
      </section>

      <section className="panel-grid">
        <section className="panel">
          <div className="panel-head">
            <h4>Recent invoices</h4>
            <span className="pill">Finance</span>
          </div>
          <div className="table">
            {invoices.slice(0, 6).map((invoice) => (
              <div key={invoice.id} className="table-row compact">
                <div>
                  <strong>
                    {invoice.student.firstName} {invoice.student.lastName}
                  </strong>
                  <div className="muted">
                    {invoice.student.admissionNo} - Due {formatDate(invoice.dueDate)}
                  </div>
                </div>
                <div>{formatMoney(toNumber(invoice.total))}</div>
                <div>
                  <span className={invoice.status === 'PAID' ? 'status active' : 'status'}>{invoice.status}</span>
                </div>
                <div className="muted">{formatDate(invoice.issueDate)}</div>
              </div>
            ))}
            {invoices.length === 0 ? <div className="muted">No invoices yet.</div> : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h4>Recent payments</h4>
            <span className="pill">Collections</span>
          </div>
          <ul className="list">
            {payments.slice(0, 6).map((payment) => (
              <li key={payment.id}>
                <span>
                  {payment.invoice.student.firstName} {payment.invoice.student.lastName}
                </span>
                <span className="muted">
                  {formatMoney(toNumber(payment.amount))} - {payment.method} - {formatDate(payment.paidAt)}
                </span>
              </li>
            ))}
            {payments.length === 0 ? <li className="muted">No payments yet.</li> : null}
          </ul>
        </section>
      </section>
    </div>
  );
}
