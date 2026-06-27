import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type BillingEvent = {
  type: 'TRIAL_ENDING' | 'RENEWAL_DUE' | 'RENEWAL_OVERDUE' | 'EXPIRING';
  eventDate: string;
  daysRemaining: number;
  tenant: { id: string; name: string; code: string; status: string };
  subscriptionId: string;
  plan: { id: string; name: string; code: string; price: string; currency: string; interval: 'MONTHLY' | 'YEARLY' };
  status: string;
  autoRenew: boolean;
};

type BillingEventResponse = { events: BillingEvent[] };

type PlatformInvoice = {
  id: string;
  tenant: { id: string; name: string; code: string; status: string };
  subscription: { id: string; status: string; autoRenew: boolean };
  planName: string;
  planCode: string;
  interval: 'MONTHLY' | 'YEARLY';
  amount: string;
  currency: string;
  status: 'DRAFT' | 'ISSUED' | 'PAID' | 'VOID';
  periodStart: string;
  periodEnd: string;
  issuedAt: string;
  dueAt?: string | null;
  paidAt?: string | null;
};

type InvoiceResponse = { invoices: PlatformInvoice[] };

const formatAmount = (amount: string, currency: string) => {
  const numeric = Number(amount);
  if (Number.isNaN(numeric)) return `${currency} ${amount}`;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(numeric);
  } catch {
    return `${currency} ${numeric.toFixed(2)}`;
  }
};

const formatDate = (value?: string | null) => {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export function PlatformBillingPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;
  const isSuperAdmin =
    state.status === 'authenticated' && state.context.platformRoles.includes('SUPER_ADMIN');

  const [events, setEvents] = useState<BillingEvent[]>([]);
  const [invoices, setInvoices] = useState<PlatformInvoice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [invoiceFilter, setInvoiceFilter] = useState<'ALL' | PlatformInvoice['status']>('ALL');

  const reload = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [eventData, invoiceData] = await Promise.all([
        apiRequest<BillingEventResponse>('/platform/billing/events?days=21', {}, accessToken),
        apiRequest<InvoiceResponse>('/platform/invoices', {}, accessToken),
      ]);
      setEvents(eventData.events);
      setInvoices(invoiceData.invoices);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load billing data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, [accessToken]);

  const metrics = useMemo(() => {
    const trial = events.filter((event) => event.type === 'TRIAL_ENDING');
    const renewals = events.filter((event) => event.type === 'RENEWAL_DUE');
    const overdue = events.filter((event) => event.type === 'RENEWAL_OVERDUE');
    const expiring = events.filter((event) => event.type === 'EXPIRING');
    const issued = invoices.filter((invoice) => invoice.status === 'ISSUED');
    const paid = invoices.filter((invoice) => invoice.status === 'PAID');
    const dueSoon = issued.filter((invoice) => {
      if (!invoice.dueAt) return false;
      const due = new Date(invoice.dueAt);
      const now = new Date();
      const diff = Math.ceil((due.getTime() - now.getTime()) / 86400000);
      return diff <= 7 && diff >= 0;
    });

    return {
      trial: trial.length,
      renewals: renewals.length,
      overdue: overdue.length,
      expiring: expiring.length,
      issued: issued.length,
      paid: paid.length,
      dueSoon: dueSoon.length,
    };
  }, [events, invoices]);

  const visibleInvoices = useMemo(() => {
    if (invoiceFilter === 'ALL') return invoices;
    return invoices.filter((invoice) => invoice.status === invoiceFilter);
  }, [invoices, invoiceFilter]);

  const handleGenerateInvoices = async () => {
    if (!accessToken) return;
    setError(null);
    setActionMessage(null);
    setGenerating(true);
    try {
      const response = await apiRequest<{ created: number }>(
        '/platform/invoices/generate?days=7',
        { method: 'POST' },
        accessToken
      );
      setActionMessage(
        response.created > 0
          ? `Generated ${response.created} invoice${response.created === 1 ? '' : 's'}.`
          : 'No invoices generated for the next 7 days.'
      );
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to generate invoices');
    } finally {
      setGenerating(false);
    }
  };

  const handleInvoiceStatus = async (invoice: PlatformInvoice, status: 'PAID' | 'VOID') => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest(`/platform/invoices/${invoice.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }, accessToken);
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update invoice');
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading billing events...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Trials ending</p>
          <h3>{metrics.trial}</h3>
          <span className="muted">{metrics.expiring} expiring soon</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Renewals due</p>
          <h3>{metrics.renewals}</h3>
          <span className="muted">{metrics.overdue} overdue</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Issued invoices</p>
          <h3>{metrics.issued}</h3>
          <span className="muted">{metrics.dueSoon} due in 7 days</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Paid invoices</p>
          <h3>{metrics.paid}</h3>
          <span className="muted">Last 90 days</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Billing events</h4>
          <span className="pill">Next 21 days</span>
        </div>

        <div className="table">
          {events.length === 0 ? (
            <div className="muted">No billing events in the selected window.</div>
          ) : (
            events.map((event) => (
              <div key={`${event.subscriptionId}-${event.eventDate}-${event.type}`} className="table-row simple">
                <div>
                  <strong>{event.tenant.name}</strong>
                  <div className="muted">{event.plan.name} - {event.plan.interval}</div>
                </div>
                <div className="muted">{event.type.split('_').join(' ')}</div>
                <div className="muted">{formatDate(event.eventDate)}</div>
                <div>
                  <span className={event.daysRemaining <= 3 ? 'status inactive' : 'status active'}>
                    {event.daysRemaining} days
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Invoices</h4>
          <span className="pill">Platform billing</span>
        </div>

        {error ? <div className="error">{error}</div> : null}
        {actionMessage ? <div className="hint">{actionMessage}</div> : null}

        <div className="form-row">
          <label className="field">
            <span>Status filter</span>
            <select
              className="select"
              value={invoiceFilter}
              onChange={(event) => setInvoiceFilter(event.target.value as typeof invoiceFilter)}
            >
              <option value="ALL">All</option>
              <option value="DRAFT">Draft</option>
              <option value="ISSUED">Issued</option>
              <option value="PAID">Paid</option>
              <option value="VOID">Void</option>
            </select>
          </label>
          {isSuperAdmin ? (
            <div className="form-row-actions">
              <button
                className="primary-button compact"
                type="button"
                onClick={handleGenerateInvoices}
                disabled={generating}
              >
                {generating ? 'Generating...' : 'Generate invoices (7 days)'}
              </button>
            </div>
          ) : null}
        </div>

        <div className="table">
          {visibleInvoices.map((invoice) => (
            <div key={invoice.id} className="table-row">
              <div>
                <strong>{invoice.tenant.name}</strong>
                <div className="muted">{invoice.planName} - {invoice.interval}</div>
              </div>
              <div className="muted">
                {formatAmount(invoice.amount, invoice.currency)}
              </div>
              <div className="muted">
                {formatDate(invoice.periodStart)} to {formatDate(invoice.periodEnd)}
              </div>
              <div>
                <span className={invoice.status === 'PAID' ? 'status active' : 'status inactive'}>
                  {invoice.status}
                </span>
              </div>
              <div className="row-actions">
                {isSuperAdmin && invoice.status === 'ISSUED' ? (
                  <button className="ghost-button" type="button" onClick={() => handleInvoiceStatus(invoice, 'PAID')}>
                    Mark paid
                  </button>
                ) : null}
                {isSuperAdmin && invoice.status !== 'VOID' ? (
                  <button className="ghost-button danger" type="button" onClick={() => handleInvoiceStatus(invoice, 'VOID')}>
                    Void
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
