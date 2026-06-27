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
  isActive: boolean;
};

type Subscription = {
  id: string;
  status: 'TRIAL' | 'ACTIVE' | 'CANCELED' | 'EXPIRED';
  startsAt: string;
  endsAt?: string | null;
  plan: Plan;
};

type Tenant = {
  id: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
  branches: { id: string; name: string }[];
  subscriptions: Subscription[];
};

type TenantResponse = { tenants: Tenant[] };
type PlanResponse = { plans: Plan[] };

const currencyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'short' });

export function PlatformOverview() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!accessToken) return;
      setLoading(true);
      setError(null);
      try {
        const [tenantData, planData] = await Promise.all([
          apiRequest<TenantResponse>('/platform/tenants', {}, accessToken),
          apiRequest<PlanResponse>('/platform/plans', {}, accessToken),
        ]);
        setTenants(tenantData.tenants);
        setPlans(planData.plans);
      } catch (err) {
        const apiError = err as ApiError;
        setError(apiError.message ?? 'Failed to load platform overview');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [accessToken]);

  const metrics = useMemo(() => {
    const totalTenants = tenants.length;
    const activeTenants = tenants.filter((tenant) => tenant.status === 'ACTIVE').length;
    const suspendedTenants = tenants.filter((tenant) => tenant.status === 'SUSPENDED').length;
    const totalBranches = tenants.reduce((sum, tenant) => sum + tenant.branches.length, 0);
    const totalPlans = plans.length;
    const activePlans = plans.filter((plan) => plan.isActive).length;

    const allSubscriptions = tenants.flatMap((tenant) => tenant.subscriptions);
    const activeSubscriptions = allSubscriptions.filter((sub) => sub.status === 'ACTIVE');
    const trialSubscriptions = allSubscriptions.filter((sub) => sub.status === 'TRIAL');
    const canceledSubscriptions = allSubscriptions.filter((sub) => sub.status === 'CANCELED');
    const expiredSubscriptions = allSubscriptions.filter((sub) => sub.status === 'EXPIRED');

    const mrr = activeSubscriptions.reduce((sum, sub) => {
      const price = Number(sub.plan.price);
      if (Number.isNaN(price)) return sum;
      const monthly = sub.plan.interval === 'YEARLY' ? price / 12 : price;
      return sum + monthly;
    }, 0);

    const planMix = plans.map((plan) => {
      const count = activeSubscriptions.filter((sub) => sub.plan.id === plan.id).length;
      return { name: plan.name, count };
    });

    const recentTenants = [...tenants].slice(0, 6);

    const now = new Date();
    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      const start = new Date(date.getFullYear(), date.getMonth(), 1);
      const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
      return {
        key: `${date.getFullYear()}-${date.getMonth()}`,
        label: monthFormat.format(date),
        start,
        end,
      };
    });

    const newTenants = months.map((month) => {
      const count = tenants.filter((tenant) => {
        const createdAt = new Date(tenant.createdAt);
        return createdAt >= month.start && createdAt <= month.end;
      }).length;
      return { label: month.label, count };
    });

    const mrrTrend = months.map((month) => {
      const value = activeSubscriptions.reduce((sum, sub) => {
        const start = new Date(sub.startsAt);
        const end = sub.endsAt ? new Date(sub.endsAt) : null;
        if (start > month.end) return sum;
        if (end && end < month.start) return sum;
        const price = Number(sub.plan.price);
        if (Number.isNaN(price)) return sum;
        const monthly = sub.plan.interval === 'YEARLY' ? price / 12 : price;
        return sum + monthly;
      }, 0);
      return { label: month.label, value };
    });

    return {
      totalTenants,
      activeTenants,
      suspendedTenants,
      totalBranches,
      totalPlans,
      activePlans,
      activeSubscriptions: activeSubscriptions.length,
      trialSubscriptions: trialSubscriptions.length,
      canceledSubscriptions: canceledSubscriptions.length,
      expiredSubscriptions: expiredSubscriptions.length,
      mrr,
      planMix,
      recentTenants,
      newTenants,
      mrrTrend,
    };
  }, [tenants, plans]);

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading platform overview...</h3>
      </section>
    );
  }

  if (error) {
    return <div className="error">{error}</div>;
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Total schools</p>
          <h3>{metrics.totalTenants}</h3>
          <span className="muted">{metrics.activeTenants} active</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Plans</p>
          <h3>{metrics.totalPlans}</h3>
          <span className="muted">{metrics.activePlans} active</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Subscriptions</p>
          <h3>{metrics.activeSubscriptions}</h3>
          <span className="muted">{metrics.trialSubscriptions} trial - {metrics.canceledSubscriptions} canceled</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Estimated MRR</p>
          <h3>{currencyFormat.format(metrics.mrr)}</h3>
          <span className="muted">Active subscriptions only</span>
        </div>
      </section>

      <section className="panel-grid">
        <div className="panel">
          <div className="panel-head">
            <h4>MRR trend</h4>
            <span className="pill">Last 6 months</span>
          </div>
          <div className="chart">
            {metrics.mrrTrend.map((item) => {
              const max = Math.max(1, ...metrics.mrrTrend.map((entry) => entry.value));
              const width = Math.round((item.value / max) * 100);
              return (
                <div key={item.label} className="chart-row">
                  <span className="muted">{item.label}</span>
                  <div className="chart-bar">
                    <div className="chart-fill secondary" style={{ width: `${width}%` }} />
                  </div>
                  <span className="pill">{currencyFormat.format(item.value)}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h4>New schools</h4>
            <span className="pill">Last 6 months</span>
          </div>
          <div className="chart">
            {metrics.newTenants.map((item) => {
              const max = Math.max(1, ...metrics.newTenants.map((entry) => entry.count));
              const width = Math.round((item.count / max) * 100);
              return (
                <div key={item.label} className="chart-row">
                  <span className="muted">{item.label}</span>
                  <div className="chart-bar">
                    <div className="chart-fill" style={{ width: `${width}%` }} />
                  </div>
                  <span className="pill">{item.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="panel-grid">
        <div className="panel">
          <div className="panel-head">
            <h4>Subscriptions by plan</h4>
            <span className="pill">Active</span>
          </div>
          <div className="chart">
            {metrics.planMix.length === 0 ? (
              <p className="muted">No plans created yet.</p>
            ) : (
              metrics.planMix.map((item) => {
                const max = Math.max(1, ...metrics.planMix.map((entry) => entry.count));
                const width = Math.round((item.count / max) * 100);
                return (
                  <div key={item.name} className="chart-row">
                    <span className="muted">{item.name}</span>
                    <div className="chart-bar">
                      <div className="chart-fill" style={{ width: `${width}%` }} />
                    </div>
                    <span className="pill">{item.count}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h4>Subscription status</h4>
            <span className="pill">Live</span>
          </div>
          <div className="chart">
            {[
              { label: 'Active', value: metrics.activeSubscriptions },
              { label: 'Trial', value: metrics.trialSubscriptions },
              { label: 'Canceled', value: metrics.canceledSubscriptions },
              { label: 'Expired', value: metrics.expiredSubscriptions },
            ].map((item) => {
              const max = Math.max(
                1,
                metrics.activeSubscriptions,
                metrics.trialSubscriptions,
                metrics.canceledSubscriptions,
                metrics.expiredSubscriptions
              );
              const width = Math.round((item.value / max) * 100);
              return (
                <div key={item.label} className="chart-row">
                  <span className="muted">{item.label}</span>
                  <div className="chart-bar">
                    <div className="chart-fill secondary" style={{ width: `${width}%` }} />
                  </div>
                  <span className="pill">{item.value}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h4>Tenant status</h4>
            <span className="pill">Live</span>
          </div>
          <div className="chart">
            <div className="chart-bar">
              <div
                className="chart-fill"
                style={{
                  width: `${metrics.totalTenants ? (metrics.activeTenants / metrics.totalTenants) * 100 : 0}%`,
                }}
              />
              <div
                className="chart-fill inactive"
                style={{
                  width: `${metrics.totalTenants ? (metrics.suspendedTenants / metrics.totalTenants) * 100 : 0}%`,
                }}
              />
            </div>
            <div className="chart-legend">
              <span>Active: {metrics.activeTenants}</span>
              <span>Suspended: {metrics.suspendedTenants}</span>
              <span>Total branches: {metrics.totalBranches}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Recent schools</h4>
          <span className="pill">Latest</span>
        </div>
        <div className="table">
          {metrics.recentTenants.map((tenant) => {
            const activeSub = tenant.subscriptions.find((sub) => sub.status === 'ACTIVE');
            return (
              <div key={tenant.id} className="table-row simple">
                <div>
                  <strong>{tenant.name}</strong>
                  <div className="muted">{tenant.code}</div>
                </div>
                <div className="muted">{activeSub?.plan?.name ?? 'No plan'}</div>
                <div className="muted">{tenant.branches.length} branches</div>
                <div>
                  <span className={tenant.status === 'ACTIVE' ? 'status active' : 'status inactive'}>
                    {tenant.status}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
