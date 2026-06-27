import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type Plan = {
  id: string;
  name: string;
  code: string;
  price: string;
  currency: string;
  interval: 'MONTHLY' | 'YEARLY';
};

type TenantSummary = {
  id: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'SUSPENDED';
};

type Subscription = {
  id: string;
  status: 'TRIAL' | 'ACTIVE' | 'CANCELED' | 'EXPIRED';
  startsAt: string;
  endsAt?: string | null;
  autoRenew: boolean;
  canceledAt?: string | null;
  plan: Plan;
  tenant: TenantSummary;
};

type SubscriptionResponse = { subscriptions: Subscription[] };

const currencyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function PlatformSubscriptionsPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;
  const isSuperAdmin =
    state.status === 'authenticated' && state.context.platformRoles.includes('SUPER_ADMIN');

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | Subscription['status']>('ALL');

  const [editing, setEditing] = useState<Subscription | null>(null);
  const [editSubscription, setEditSubscription] = useState({
    id: '',
    status: 'ACTIVE' as Subscription['status'],
    startsAt: '',
    endsAt: '',
    autoRenew: true,
  });

  const reload = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<SubscriptionResponse>('/platform/subscriptions', {}, accessToken);
      setSubscriptions(data.subscriptions);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load subscriptions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, [accessToken]);

  const metrics = useMemo(() => {
    const active = subscriptions.filter((sub) => sub.status === 'ACTIVE');
    const trial = subscriptions.filter((sub) => sub.status === 'TRIAL');
    const canceled = subscriptions.filter((sub) => sub.status === 'CANCELED');
    const expired = subscriptions.filter((sub) => sub.status === 'EXPIRED');
    const autoRenew = subscriptions.filter((sub) => sub.autoRenew);
    const mrr = active.reduce((sum, sub) => {
      const price = Number(sub.plan.price);
      if (Number.isNaN(price)) return sum;
      const monthly = sub.plan.interval === 'YEARLY' ? price / 12 : price;
      return sum + monthly;
    }, 0);
    return {
      active: active.length,
      trial: trial.length,
      canceled: canceled.length,
      expired: expired.length,
      autoRenew: autoRenew.length,
      mrr,
      total: subscriptions.length,
    };
  }, [subscriptions]);

  const visibleSubscriptions = useMemo(() => {
    if (filter === 'ALL') return subscriptions;
    return subscriptions.filter((sub) => sub.status === filter);
  }, [subscriptions, filter]);

  const toDateInput = (value?: string | null) =>
    value ? new Date(value).toISOString().slice(0, 10) : '';

  const toIso = (value: string) => (value ? new Date(value).toISOString() : undefined);

  const handleUpdate = async () => {
    if (!accessToken || !editing) return;
    setError(null);
    try {
      await apiRequest(`/platform/subscriptions/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editSubscription.status,
          startsAt: editSubscription.startsAt ? toIso(editSubscription.startsAt) : undefined,
          endsAt: editSubscription.endsAt ? toIso(editSubscription.endsAt) : null,
          autoRenew: editSubscription.autoRenew,
        }),
      }, accessToken);
      setEditing(null);
      setEditSubscription({
        id: '',
        status: 'ACTIVE',
        startsAt: '',
        endsAt: '',
        autoRenew: true,
      });
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update subscription');
    }
  };

  const handleQuickStatus = async (subscription: Subscription, status: Subscription['status']) => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest(`/platform/subscriptions/${subscription.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }, accessToken);
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update subscription');
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading subscriptions...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Active</p>
          <h3>{metrics.active}</h3>
          <span className="muted">Total subscriptions: {metrics.total}</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Trials</p>
          <h3>{metrics.trial}</h3>
          <span className="muted">{metrics.autoRenew} auto-renewing</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Canceled</p>
          <h3>{metrics.canceled}</h3>
          <span className="muted">{metrics.expired} expired</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Estimated MRR</p>
          <h3>{currencyFormat.format(metrics.mrr)}</h3>
          <span className="muted">Active subscriptions only</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Subscriptions</h4>
          <span className="pill">Lifecycle</span>
        </div>

        {error ? <div className="error">{error}</div> : null}

        <div className="form-grid">
          <label className="field">
            <span>Status filter</span>
            <select className="select" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
              <option value="ALL">All</option>
              <option value="ACTIVE">Active</option>
              <option value="TRIAL">Trial</option>
              <option value="CANCELED">Canceled</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </label>
        </div>

        {editing && isSuperAdmin ? (
          <div className="panel sub-panel">
            <div className="panel-head">
              <h4>Edit subscription</h4>
              <span className="pill">Selected</span>
            </div>
            <div className="form-grid">
              <label className="field">
                <span>Status</span>
                <select
                  className="select"
                  value={editSubscription.status}
                  onChange={(event) =>
                    setEditSubscription({ ...editSubscription, status: event.target.value as Subscription['status'] })
                  }
                >
                  <option value="ACTIVE">Active</option>
                  <option value="TRIAL">Trial</option>
                  <option value="CANCELED">Canceled</option>
                  <option value="EXPIRED">Expired</option>
                </select>
              </label>
              <label className="field">
                <span>Start date</span>
                <input
                  className="input"
                  type="date"
                  value={editSubscription.startsAt}
                  onChange={(event) => setEditSubscription({ ...editSubscription, startsAt: event.target.value })}
                />
              </label>
              <label className="field">
                <span>End date</span>
                <input
                  className="input"
                  type="date"
                  value={editSubscription.endsAt}
                  onChange={(event) => setEditSubscription({ ...editSubscription, endsAt: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Auto-renew</span>
                <select
                  className="select"
                  value={editSubscription.autoRenew ? 'true' : 'false'}
                  onChange={(event) =>
                    setEditSubscription({ ...editSubscription, autoRenew: event.target.value === 'true' })
                  }
                >
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </select>
              </label>
            </div>
            <div className="form-actions">
              <button className="primary-button" type="button" onClick={handleUpdate}>
                Save changes
              </button>
              <button
                className="ghost-button"
                type="button"
                onClick={() => {
                  setEditing(null);
                  setEditSubscription({
                    id: '',
                    status: 'ACTIVE',
                    startsAt: '',
                    endsAt: '',
                    autoRenew: true,
                  });
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="table">
          {visibleSubscriptions.map((subscription) => (
            <div key={subscription.id} className="table-row">
              <div>
                <strong>{subscription.tenant.name}</strong>
                <div className="muted">{subscription.plan.name} - {subscription.plan.interval}</div>
              </div>
              <div className="muted">
                {toDateInput(subscription.startsAt)} to {subscription.endsAt ? toDateInput(subscription.endsAt) : 'open'}
              </div>
              <div>
                <span className={subscription.status === 'ACTIVE' ? 'status active' : 'status inactive'}>
                  {subscription.status}
                </span>
              </div>
              <div>
                <span className={subscription.autoRenew ? 'status active' : 'status inactive'}>
                  {subscription.autoRenew ? 'Auto-renew' : 'Manual'}
                </span>
              </div>
              <div className="row-actions">
                {isSuperAdmin ? (
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() => {
                      setEditing(subscription);
                      setEditSubscription({
                        id: subscription.id,
                        status: subscription.status,
                        startsAt: toDateInput(subscription.startsAt),
                        endsAt: toDateInput(subscription.endsAt),
                        autoRenew: subscription.autoRenew,
                      });
                    }}
                  >
                    Edit
                  </button>
                ) : null}
                {isSuperAdmin && subscription.status !== 'CANCELED' ? (
                  <button
                    className="ghost-button danger"
                    type="button"
                    onClick={() => handleQuickStatus(subscription, 'CANCELED')}
                  >
                    Cancel
                  </button>
                ) : null}
                {isSuperAdmin && subscription.status !== 'ACTIVE' ? (
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() => handleQuickStatus(subscription, 'ACTIVE')}
                  >
                    Activate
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
