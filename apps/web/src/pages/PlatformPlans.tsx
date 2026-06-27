import { useEffect, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type Plan = {
  id: string;
  name: string;
  code: string;
  price: string;
  currency: string;
  interval: 'MONTHLY' | 'YEARLY';
  trialDays?: number | null;
  maxBranches?: number | null;
  maxStudents?: number | null;
  maxStaff?: number | null;
  isActive: boolean;
};

type PlanResponse = { plans: Plan[] };

export function PlatformPlansPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;
  const isSuperAdmin =
    state.status === 'authenticated' && state.context.platformRoles.includes('SUPER_ADMIN');

  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [newPlan, setNewPlan] = useState({
    name: '',
    code: '',
    price: '0',
    currency: 'USD',
    interval: 'MONTHLY',
    trialDays: '',
    maxBranches: '',
    maxStudents: '',
    maxStaff: '',
  });

  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [editPlan, setEditPlan] = useState({
    id: '',
    name: '',
    code: '',
    price: '',
    currency: 'USD',
    interval: 'MONTHLY' as 'MONTHLY' | 'YEARLY',
    trialDays: '',
    maxBranches: '',
    maxStudents: '',
    maxStaff: '',
  });

  const reload = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<PlanResponse>('/platform/plans', {}, accessToken);
      setPlans(data.plans);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load plans');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, [accessToken]);

  const handleCreatePlan = async () => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest('/platform/plans', {
        method: 'POST',
        body: JSON.stringify({
          name: newPlan.name,
          code: newPlan.code,
          price: Number(newPlan.price),
          currency: newPlan.currency,
          interval: newPlan.interval,
          trialDays: newPlan.trialDays ? Number(newPlan.trialDays) : undefined,
          maxBranches: newPlan.maxBranches ? Number(newPlan.maxBranches) : undefined,
          maxStudents: newPlan.maxStudents ? Number(newPlan.maxStudents) : undefined,
          maxStaff: newPlan.maxStaff ? Number(newPlan.maxStaff) : undefined,
        }),
      }, accessToken);
      setNewPlan({
        name: '',
        code: '',
        price: '0',
        currency: 'USD',
        interval: 'MONTHLY',
        trialDays: '',
        maxBranches: '',
        maxStudents: '',
        maxStaff: '',
      });
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to create plan');
    }
  };

  const handleUpdatePlan = async () => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest(`/platform/plans/${editPlan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editPlan.name,
          code: editPlan.code,
          price: Number(editPlan.price),
          currency: editPlan.currency,
          interval: editPlan.interval,
          trialDays: editPlan.trialDays ? Number(editPlan.trialDays) : undefined,
          maxBranches: editPlan.maxBranches ? Number(editPlan.maxBranches) : undefined,
          maxStudents: editPlan.maxStudents ? Number(editPlan.maxStudents) : undefined,
          maxStaff: editPlan.maxStaff ? Number(editPlan.maxStaff) : undefined,
        }),
      }, accessToken);
      setEditingPlan(null);
      setEditPlan({
        id: '',
        name: '',
        code: '',
        price: '',
        currency: 'USD',
        interval: 'MONTHLY',
        trialDays: '',
        maxBranches: '',
        maxStudents: '',
        maxStaff: '',
      });
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update plan');
    }
  };

  const handleTogglePlan = async (plan: Plan) => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest(`/platform/plans/${plan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !plan.isActive }),
      }, accessToken);
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update plan status');
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading plans...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="panel">
        <div className="panel-head">
          <h4>Subscription Plans</h4>
          <span className="pill">Platform</span>
        </div>

        {error ? <div className="error">{error}</div> : null}

        {isSuperAdmin ? (
          <div className="form-stack">
            <div className="form-section">
              <div className="form-section-title">Plan details</div>
              <div className="form-grid">
                <label className="field">
                  <span>Plan name</span>
                  <input
                    className="input"
                    value={newPlan.name}
                    onChange={(event) => setNewPlan({ ...newPlan, name: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Code</span>
                  <input
                    className="input"
                    value={newPlan.code}
                    onChange={(event) => setNewPlan({ ...newPlan, code: event.target.value.toUpperCase() })}
                  />
                </label>
                <label className="field">
                  <span>Price</span>
                  <input
                    className="input"
                    value={newPlan.price}
                    onChange={(event) => setNewPlan({ ...newPlan, price: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Currency</span>
                  <input
                    className="input"
                    value={newPlan.currency}
                    onChange={(event) => setNewPlan({ ...newPlan, currency: event.target.value.toUpperCase() })}
                  />
                </label>
              </div>
            </div>

            <div className="form-section">
              <div className="form-section-title">Billing & limits</div>
              <div className="form-grid">
                <label className="field">
                  <span>Interval</span>
                  <select
                    className="select"
                    value={newPlan.interval}
                    onChange={(event) =>
                      setNewPlan({ ...newPlan, interval: event.target.value as 'MONTHLY' | 'YEARLY' })
                    }
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="YEARLY">Yearly</option>
                  </select>
                </label>
                <label className="field">
                  <span>Trial days</span>
                  <input
                    className="input"
                    value={newPlan.trialDays}
                    onChange={(event) => setNewPlan({ ...newPlan, trialDays: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Max branches</span>
                  <input
                    className="input"
                    value={newPlan.maxBranches}
                    onChange={(event) => setNewPlan({ ...newPlan, maxBranches: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Max students</span>
                  <input
                    className="input"
                    value={newPlan.maxStudents}
                    onChange={(event) => setNewPlan({ ...newPlan, maxStudents: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Max staff</span>
                  <input
                    className="input"
                    value={newPlan.maxStaff}
                    onChange={(event) => setNewPlan({ ...newPlan, maxStaff: event.target.value })}
                  />
                </label>
              </div>
            </div>

            <div className="form-actions">
              <button className="primary-button" type="button" onClick={handleCreatePlan}>
                Create plan
              </button>
            </div>
          </div>
        ) : (
          <div className="hint">Only super admins can create or edit plans.</div>
        )}

        {editingPlan && isSuperAdmin ? (
          <div className="panel sub-panel">
            <div className="panel-head">
              <h4>Edit plan</h4>
              <span className="pill">Selected</span>
            </div>
            <div className="form-stack">
              <div className="form-section">
                <div className="form-section-title">Plan details</div>
                <div className="form-grid">
                  <label className="field">
                    <span>Plan name</span>
                    <input
                      className="input"
                      value={editPlan.name}
                      onChange={(event) => setEditPlan({ ...editPlan, name: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Code</span>
                    <input
                      className="input"
                      value={editPlan.code}
                      onChange={(event) => setEditPlan({ ...editPlan, code: event.target.value.toUpperCase() })}
                    />
                  </label>
                  <label className="field">
                    <span>Price</span>
                    <input
                      className="input"
                      value={editPlan.price}
                      onChange={(event) => setEditPlan({ ...editPlan, price: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Currency</span>
                    <input
                      className="input"
                      value={editPlan.currency}
                      onChange={(event) => setEditPlan({ ...editPlan, currency: event.target.value.toUpperCase() })}
                    />
                  </label>
                </div>
              </div>

              <div className="form-section">
                <div className="form-section-title">Billing & limits</div>
                <div className="form-grid">
                  <label className="field">
                    <span>Interval</span>
                    <select
                      className="select"
                      value={editPlan.interval}
                      onChange={(event) =>
                        setEditPlan({ ...editPlan, interval: event.target.value as 'MONTHLY' | 'YEARLY' })
                      }
                    >
                      <option value="MONTHLY">Monthly</option>
                      <option value="YEARLY">Yearly</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Trial days</span>
                    <input
                      className="input"
                      value={editPlan.trialDays}
                      onChange={(event) => setEditPlan({ ...editPlan, trialDays: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Max branches</span>
                    <input
                      className="input"
                      value={editPlan.maxBranches}
                      onChange={(event) => setEditPlan({ ...editPlan, maxBranches: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Max students</span>
                    <input
                      className="input"
                      value={editPlan.maxStudents}
                      onChange={(event) => setEditPlan({ ...editPlan, maxStudents: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Max staff</span>
                    <input
                      className="input"
                      value={editPlan.maxStaff}
                      onChange={(event) => setEditPlan({ ...editPlan, maxStaff: event.target.value })}
                    />
                  </label>
                </div>
              </div>

              <div className="form-actions">
                <button className="primary-button" type="button" onClick={handleUpdatePlan}>
                  Save plan
                </button>
                <button
                  className="ghost-button"
                  type="button"
                  onClick={() => {
                    setEditingPlan(null);
                    setEditPlan({
                      id: '',
                      name: '',
                      code: '',
                      price: '',
                      currency: 'USD',
                      interval: 'MONTHLY',
                      maxBranches: '',
                      maxStudents: '',
                      maxStaff: '',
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
          {plans.map((plan) => (
            <div key={plan.id} className="table-row">
              <div>
                <strong>{plan.name}</strong>
                <div className="muted">{plan.code} - {plan.interval}</div>
              </div>
              <div className="muted">
                {plan.currency} {plan.price}
              </div>
              <div className="muted">
                {plan.maxBranches ?? 'unlimited'} branches | {plan.maxStudents ?? 'unlimited'} students |{' '}
                {plan.maxStaff ?? 'unlimited'} staff | {plan.trialDays ?? 0} trial days
              </div>
              <div>
                <span className={plan.isActive ? 'status active' : 'status inactive'}>
                  {plan.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              {isSuperAdmin ? (
                <div className="row-actions">
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() => {
                      setEditingPlan(plan);
                      setEditPlan({
                        id: plan.id,
                        name: plan.name,
                        code: plan.code,
                        price: plan.price,
                        currency: plan.currency,
                        interval: plan.interval,
                        trialDays: plan.trialDays?.toString() ?? '',
                        maxBranches: plan.maxBranches?.toString() ?? '',
                        maxStudents: plan.maxStudents?.toString() ?? '',
                        maxStaff: plan.maxStaff?.toString() ?? '',
                      });
                    }}
                  >
                    Edit
                  </button>
                  <button className="ghost-button" type="button" onClick={() => handleTogglePlan(plan)}>
                    {plan.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
