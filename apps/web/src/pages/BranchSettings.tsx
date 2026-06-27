import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type Branch = {
  id: string;
  name: string;
  code: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  isActive: boolean;
};

type BranchResponse = { branches: Branch[] };

export function BranchSettingsPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    email: '',
    isActive: true,
  });

  const activeBranch = useMemo(() => {
    if (!branches.length) return null;
    if (selectedBranchId) {
      return branches.find((item) => item.id === selectedBranchId) ?? branches[0];
    }
    return branches[0];
  }, [branches, selectedBranchId]);

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<BranchResponse>('/branches', {}, accessToken);
      setBranches(data.branches);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load branch settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken]);

  useEffect(() => {
    if (!activeBranch) return;
    setForm({
      name: activeBranch.name,
      code: activeBranch.code,
      address: activeBranch.address ?? '',
      phone: activeBranch.phone ?? '',
      email: activeBranch.email ?? '',
      isActive: activeBranch.isActive,
    });
  }, [activeBranch?.id]);

  const handleSave = async () => {
    if (!accessToken || !activeBranch) return;
    if (!form.name.trim() || !form.code.trim()) {
      setError('Branch name and code are required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(
        `/branches/${activeBranch.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name.trim(),
            code: form.code.trim(),
            address: form.address.trim() || undefined,
            phone: form.phone.trim() || undefined,
            email: form.email.trim() || undefined,
            isActive: form.isActive,
          }),
        },
        accessToken
      );
      setSuccess('Branch settings updated.');
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update branch settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading branch settings...</h3>
      </section>
    );
  }

  if (!activeBranch) {
    return (
      <section className="panel">
        <div className="error">No branch available in your scope.</div>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="panel">
        <div className="panel-head">
          <h4>Branch settings</h4>
          <span className="pill">{activeBranch.name}</span>
        </div>

        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-section">
          <div className="form-section-title">Branch profile</div>
          <div className="form-grid">
            <label className="field">
              <span>Branch name</span>
              <input
                className="input"
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Branch code</span>
              <input
                className="input"
                value={form.code}
                onChange={(event) => setForm((prev) => ({ ...prev, code: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Address</span>
              <input
                className="input"
                value={form.address}
                onChange={(event) => setForm((prev) => ({ ...prev, address: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Phone</span>
              <input
                className="input"
                value={form.phone}
                onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Email</span>
              <input
                className="input"
                type="email"
                value={form.email}
                onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Status</span>
              <select
                className="select"
                value={form.isActive ? 'ACTIVE' : 'INACTIVE'}
                onChange={(event) => setForm((prev) => ({ ...prev, isActive: event.target.value === 'ACTIVE' }))}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </label>
          </div>

          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
