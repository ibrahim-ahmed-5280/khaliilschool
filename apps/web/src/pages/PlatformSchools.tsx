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
  status: string;
  startsAt: string;
  endsAt?: string | null;
  plan: Plan;
};

type TenantBrand = {
  displayName?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
};

type Tenant = {
  id: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'SUSPENDED';
  timezone?: string | null;
  currency?: string | null;
  brand?: TenantBrand | null;
  branches: { id: string; name: string; code: string; address?: string | null; phone?: string | null; email?: string | null }[];
  subscriptions: Subscription[];
};

type TenantResponse = { tenants: Tenant[] };
type PlanResponse = { plans: Plan[] };

export function PlatformSchoolsPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;
  const isSuperAdmin =
    state.status === 'authenticated' && state.context.platformRoles.includes('SUPER_ADMIN');

  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const defaultNewTenant = {
    name: '',
    code: '',
    status: 'ACTIVE' as Tenant['status'],
    timezone: 'Africa/Mogadishu',
    currency: 'USD',
    planId: '',
    branchName: 'Main Campus',
    branchCode: 'MAIN',
    brandLogoUrl: '',
    brandPrimaryColor: '#1d2b53',
    brandSecondaryColor: '#7ab8ff',
    brandAccentColor: '#7ab8ff',
  };

  const [newTenant, setNewTenant] = useState(defaultNewTenant);

  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [editTenant, setEditTenant] = useState({
    id: '',
    name: '',
    code: '',
    timezone: '',
    currency: '',
    status: 'ACTIVE' as Tenant['status'],
    planId: '',
    brandLogoUrl: '',
    brandPrimaryColor: '#1d2b53',
    brandSecondaryColor: '#7ab8ff',
    brandAccentColor: '#7ab8ff',
  });

  const reload = async () => {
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
      setError(apiError.message ?? 'Failed to load schools');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, [accessToken]);

  const activePlans = useMemo(() => plans.filter((plan) => plan.isActive), [plans]);

  const normalize = (value: string) => {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  };

  const buildBrandPayload = (source: typeof newTenant | typeof editTenant) => {
    const payload = {
      logoUrl: normalize(source.brandLogoUrl),
      primaryColor: normalize(source.brandPrimaryColor),
      secondaryColor: normalize(source.brandSecondaryColor),
      accentColor: normalize(source.brandAccentColor),
    };
    const hasValue = Object.values(payload).some(Boolean);
    return hasValue ? payload : undefined;
  };

  const handleCreateTenant = async () => {
    if (!accessToken) return;
    if (!newTenant.name.trim()) {
      setError('School name is required.');
      return;
    }
    if (!newTenant.code.trim()) {
      setError('School code is required.');
      return;
    }
    if (!newTenant.branchName.trim()) {
      setError('Main branch name is required.');
      return;
    }
    if (!newTenant.branchCode.trim()) {
      setError('Main branch code is required.');
      return;
    }
    setError(null);
    try {
      const brandPayload = buildBrandPayload(newTenant);
      const branchPayload = {
        name: newTenant.branchName,
        code: newTenant.branchCode,
      };
      await apiRequest('/platform/tenants', {
        method: 'POST',
        body: JSON.stringify({
          name: newTenant.name,
          code: newTenant.code,
          status: newTenant.status,
          timezone: newTenant.timezone,
          currency: newTenant.currency,
          planId: newTenant.planId || undefined,
          branch: branchPayload,
          ...(brandPayload ? { brand: brandPayload } : {}),
        }),
      }, accessToken);
      setNewTenant(defaultNewTenant);
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to create school');
    }
  };

  const handleStatusToggle = async (tenant: Tenant) => {
    if (!accessToken) return;
    const nextStatus = tenant.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    await apiRequest(`/platform/tenants/${tenant.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    }, accessToken);
    reload();
  };

  const handleDeleteTenant = async (tenant: Tenant) => {
    if (!accessToken) return;
    if (!confirm(`Delete ${tenant.name}? This cannot be undone.`)) return;
    await apiRequest(`/platform/tenants/${tenant.id}`, { method: 'DELETE' }, accessToken);
    reload();
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading schools...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="panel">
        <div className="panel-head">
          <h4>Schools</h4>
          <span className="pill">Tenants</span>
        </div>

        {error ? <div className="error">{error}</div> : null}

        {isSuperAdmin ? (
          <div className="form-stack">
            <div className="form-section">
              <div className="form-section-title">School profile</div>
              <div className="form-grid">
                <label className="field">
                  <span>School name</span>
                  <input
                    className="input"
                    value={newTenant.name}
                    onChange={(event) => setNewTenant({ ...newTenant, name: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Code</span>
                  <input
                    className="input"
                    value={newTenant.code}
                    onChange={(event) => setNewTenant({ ...newTenant, code: event.target.value.toLowerCase() })}
                  />
                </label>
                <label className="field">
                  <span>Timezone</span>
                  <input
                    className="input"
                    value={newTenant.timezone}
                    onChange={(event) => setNewTenant({ ...newTenant, timezone: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Currency</span>
                  <input
                    className="input"
                    value={newTenant.currency}
                    onChange={(event) => setNewTenant({ ...newTenant, currency: event.target.value.toUpperCase() })}
                  />
                </label>
              </div>
            </div>

            <div className="form-section">
              <div className="form-section-title">Brand identity</div>
              <div className="form-grid">
                <label className="field">
                  <span>Logo URL</span>
                  <input
                    className="input"
                    value={newTenant.brandLogoUrl}
                    onChange={(event) => setNewTenant({ ...newTenant, brandLogoUrl: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Primary color</span>
                  <input
                    className="input"
                    value={newTenant.brandPrimaryColor}
                    onChange={(event) => setNewTenant({ ...newTenant, brandPrimaryColor: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Secondary color</span>
                  <input
                    className="input"
                    value={newTenant.brandSecondaryColor}
                    onChange={(event) => setNewTenant({ ...newTenant, brandSecondaryColor: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Accent color</span>
                  <input
                    className="input"
                    value={newTenant.brandAccentColor}
                    onChange={(event) => setNewTenant({ ...newTenant, brandAccentColor: event.target.value })}
                  />
                </label>
              </div>
            </div>

            <div className="form-section">
              <div className="form-section-title">Main branch</div>
              <div className="form-grid">
                <label className="field">
                  <span>Branch name</span>
                  <input
                    className="input"
                    value={newTenant.branchName}
                    onChange={(event) => setNewTenant({ ...newTenant, branchName: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Branch code</span>
                  <input
                    className="input"
                    value={newTenant.branchCode}
                    onChange={(event) => setNewTenant({ ...newTenant, branchCode: event.target.value.toUpperCase() })}
                  />
                </label>
                <label className="field">
                  <span>Status</span>
                  <select
                    className="select"
                    value={newTenant.status}
                    onChange={(event) => setNewTenant({ ...newTenant, status: event.target.value as Tenant['status'] })}
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="SUSPENDED">Suspended</option>
                  </select>
                </label>
                <label className="field">
                  <span>Assign plan</span>
                  <select
                    className="select"
                    value={newTenant.planId}
                    onChange={(event) => setNewTenant({ ...newTenant, planId: event.target.value })}
                  >
                    <option value="">No plan yet</option>
                    {activePlans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="form-actions">
              <button className="primary-button" type="button" onClick={handleCreateTenant}>
                Create school
              </button>
            </div>
          </div>
        ) : null}

        {editingTenant && isSuperAdmin ? (
          <div className="panel sub-panel">
            <div className="panel-head">
              <h4>Edit school</h4>
              <span className="pill">Selected</span>
            </div>
            <div className="form-stack">
              <div className="form-section">
                <div className="form-section-title">School profile</div>
                <div className="form-grid">
                  <label className="field">
                    <span>School name</span>
                    <input
                      className="input"
                      value={editTenant.name}
                      onChange={(event) => setEditTenant({ ...editTenant, name: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Code</span>
                    <input
                      className="input"
                      value={editTenant.code}
                      onChange={(event) => setEditTenant({ ...editTenant, code: event.target.value.toLowerCase() })}
                    />
                  </label>
                  <label className="field">
                    <span>Timezone</span>
                    <input
                      className="input"
                      value={editTenant.timezone}
                      onChange={(event) => setEditTenant({ ...editTenant, timezone: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Currency</span>
                    <input
                      className="input"
                      value={editTenant.currency}
                      onChange={(event) => setEditTenant({ ...editTenant, currency: event.target.value.toUpperCase() })}
                    />
                  </label>
                  <label className="field">
                    <span>Status</span>
                    <select
                      className="select"
                      value={editTenant.status}
                      onChange={(event) =>
                        setEditTenant({ ...editTenant, status: event.target.value as Tenant['status'] })
                      }
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="SUSPENDED">Suspended</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="form-section">
                <div className="form-section-title">Brand identity</div>
                <div className="form-grid">
                  <label className="field">
                    <span>Logo URL</span>
                    <input
                      className="input"
                      value={editTenant.brandLogoUrl}
                      onChange={(event) => setEditTenant({ ...editTenant, brandLogoUrl: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Primary color</span>
                    <input
                      className="input"
                      value={editTenant.brandPrimaryColor}
                      onChange={(event) => setEditTenant({ ...editTenant, brandPrimaryColor: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Secondary color</span>
                    <input
                      className="input"
                      value={editTenant.brandSecondaryColor}
                      onChange={(event) => setEditTenant({ ...editTenant, brandSecondaryColor: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Accent color</span>
                    <input
                      className="input"
                      value={editTenant.brandAccentColor}
                      onChange={(event) => setEditTenant({ ...editTenant, brandAccentColor: event.target.value })}
                    />
                  </label>
                </div>
              </div>

              <div className="form-section">
                <div className="form-section-title">Subscription</div>
                <div className="form-grid">
                  <label className="field">
                    <span>Assign new plan</span>
                    <select
                      className="select"
                      value={editTenant.planId}
                      onChange={(event) => setEditTenant({ ...editTenant, planId: event.target.value })}
                    >
                      <option value="">Keep current plan</option>
                      {activePlans.map((plan) => (
                        <option key={plan.id} value={plan.id}>
                          {plan.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="form-actions">
                <button
                  className="primary-button"
                  type="button"
                  onClick={async () => {
                    if (!accessToken) return;
                    setError(null);
                    try {
                      const brandPayload = buildBrandPayload(editTenant);
                      await apiRequest(`/platform/tenants/${editTenant.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                          name: editTenant.name,
                          code: editTenant.code,
                          timezone: editTenant.timezone,
                          currency: editTenant.currency,
                          status: editTenant.status,
                          ...(brandPayload ? { brand: brandPayload } : {}),
                        }),
                      }, accessToken);

                      if (editTenant.planId) {
                        await apiRequest(`/platform/tenants/${editTenant.id}/subscription`, {
                          method: 'POST',
                          body: JSON.stringify({ planId: editTenant.planId }),
                        }, accessToken);
                      }

                      setEditingTenant(null);
                      setEditTenant({
                        id: '',
                        name: '',
                        code: '',
                        timezone: '',
                        currency: '',
                        status: 'ACTIVE',
                        planId: '',
                        brandLogoUrl: '',
                        brandPrimaryColor: '#1d2b53',
                        brandSecondaryColor: '#7ab8ff',
                        brandAccentColor: '#7ab8ff',
                      });
                      reload();
                    } catch (err) {
                      const apiError = err as ApiError;
                      setError(apiError.message ?? 'Failed to update tenant');
                    }
                  }}
                >
                  Save changes
                </button>
                <button
                  className="ghost-button"
                  type="button"
                  onClick={() => {
                    setEditingTenant(null);
                    setEditTenant({
                      id: '',
                      name: '',
                      code: '',
                      timezone: '',
                      currency: '',
                      status: 'ACTIVE',
                      planId: '',
                      brandLogoUrl: '',
                      brandPrimaryColor: '#1d2b53',
                      brandSecondaryColor: '#7ab8ff',
                      brandAccentColor: '#7ab8ff',
                    });
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="table">
          {tenants.map((tenant) => {
            const activeSubscription =
              tenant.subscriptions.find((sub) => sub.status === 'ACTIVE') ?? tenant.subscriptions[0];
            return (
              <div key={tenant.id} className="table-row compact">
                <div>
                  <strong>{tenant.name}</strong>
                  <div className="muted">{tenant.code} - {tenant.branches.length} branches</div>
                </div>
                <div className="muted">
                  {activeSubscription?.plan?.name ?? 'No plan'}
                </div>
                <div>
                  <span className={tenant.status === 'ACTIVE' ? 'status active' : 'status inactive'}>
                    {tenant.status}
                  </span>
                </div>
                <div className="row-actions">
                  {isSuperAdmin ? (
                    <button
                      className="ghost-button"
                      type="button"
                      onClick={() => {
                        setEditingTenant(tenant);
                        setEditTenant({
                          id: tenant.id,
                          name: tenant.name,
                          code: tenant.code,
                          timezone: tenant.timezone ?? '',
                          currency: tenant.currency ?? '',
                          status: tenant.status,
                          planId: '',
                          brandLogoUrl: tenant.brand?.logoUrl ?? '',
                          brandPrimaryColor: tenant.brand?.primaryColor ?? '#1d2b53',
                          brandSecondaryColor: tenant.brand?.secondaryColor ?? '#7ab8ff',
                          brandAccentColor: tenant.brand?.accentColor ?? '#7ab8ff',
                        });
                      }}
                    >
                      Edit
                    </button>
                  ) : null}
                  {isSuperAdmin ? (
                    <button className="ghost-button" type="button" onClick={() => handleStatusToggle(tenant)}>
                      {tenant.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </button>
                  ) : null}
                  {isSuperAdmin ? (
                    <button className="ghost-button danger" type="button" onClick={() => handleDeleteTenant(tenant)}>
                      Delete
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
