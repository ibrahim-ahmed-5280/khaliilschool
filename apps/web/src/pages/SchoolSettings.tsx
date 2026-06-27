import { useEffect, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';
import { buildBrandFromTenant, useBrand } from '../brand';

type TenantResponse = {
  tenant: {
    id: string;
    name: string;
    code: string;
    timezone?: string | null;
    currency?: string | null;
    brand: {
      displayName?: string | null;
      logoUrl?: string | null;
      primaryColor?: string | null;
      secondaryColor?: string | null;
      accentColor?: string | null;
    } | null;
  } | null;
};

export function SchoolSettingsPage() {
  const { state } = useAuth();
  const { setBrand } = useBrand();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    timezone: '',
    currency: '',
    displayName: '',
    logoUrl: '',
    primaryColor: '',
    secondaryColor: '',
    accentColor: '',
  });

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<TenantResponse>('/tenants/me', {}, accessToken);
      if (data.tenant) {
        setForm({
          name: data.tenant.name ?? '',
          code: data.tenant.code ?? '',
          timezone: data.tenant.timezone ?? '',
          currency: data.tenant.currency ?? '',
          displayName: data.tenant.brand?.displayName ?? data.tenant.name ?? '',
          logoUrl: data.tenant.brand?.logoUrl ?? '',
          primaryColor: data.tenant.brand?.primaryColor ?? '#1d2b53',
          secondaryColor: data.tenant.brand?.secondaryColor ?? '#7ab8ff',
          accentColor: data.tenant.brand?.accentColor ?? '#7ab8ff',
        });
      }
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load school settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken]);

  const clean = (value: string) => {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  };

  const handleSave = async () => {
    if (!accessToken) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(
        '/tenants/me',
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.name.trim(),
            code: form.code.trim(),
            timezone: clean(form.timezone),
            currency: clean(form.currency),
          }),
        },
        accessToken
      );

      await apiRequest(
        '/tenants/me/brand',
        {
          method: 'PUT',
          body: JSON.stringify({
            displayName: clean(form.displayName),
            logoUrl: clean(form.logoUrl),
            primaryColor: clean(form.primaryColor),
            secondaryColor: clean(form.secondaryColor),
            accentColor: clean(form.accentColor),
          }),
        },
        accessToken
      );

      const refreshed = await apiRequest<TenantResponse>('/tenants/me', {}, accessToken);
      if (refreshed.tenant) {
        setBrand(buildBrandFromTenant(refreshed.tenant.brand, refreshed.tenant.name));
      }
      setSuccess('School settings updated.');
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to save school settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading school settings...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="panel">
        <div className="panel-head">
          <h4>School settings</h4>
          <span className="pill">School Admin</span>
        </div>

        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-stack">
          <div className="form-section">
            <div className="form-section-title">School profile</div>
            <div className="form-grid">
              <label className="field">
                <span>School name</span>
                <input
                  className="input"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Code</span>
                <input
                  className="input"
                  value={form.code}
                  onChange={(event) => setForm({ ...form, code: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Timezone</span>
                <input
                  className="input"
                  value={form.timezone}
                  onChange={(event) => setForm({ ...form, timezone: event.target.value })}
                  placeholder="Africa/Mogadishu"
                />
              </label>
              <label className="field">
                <span>Currency</span>
                <input
                  className="input"
                  value={form.currency}
                  onChange={(event) => setForm({ ...form, currency: event.target.value })}
                  placeholder="USD"
                />
              </label>
            </div>
          </div>

          <div className="form-section">
            <div className="form-section-title">Brand identity</div>
            <div className="form-grid">
              <label className="field">
                <span>Display name</span>
                <input
                  className="input"
                  value={form.displayName}
                  onChange={(event) => setForm({ ...form, displayName: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Logo URL</span>
                <input
                  className="input"
                  value={form.logoUrl}
                  onChange={(event) => setForm({ ...form, logoUrl: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Primary color</span>
                <input
                  className="input"
                  value={form.primaryColor}
                  onChange={(event) => setForm({ ...form, primaryColor: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Secondary color</span>
                <input
                  className="input"
                  value={form.secondaryColor}
                  onChange={(event) => setForm({ ...form, secondaryColor: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Accent color</span>
                <input
                  className="input"
                  value={form.accentColor}
                  onChange={(event) => setForm({ ...form, accentColor: event.target.value })}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="form-actions">
          <button className="primary-button" type="button" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </section>
    </div>
  );
}
