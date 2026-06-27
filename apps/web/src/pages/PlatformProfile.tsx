import { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type Profile = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  status: string;
};

type ProfileResponse = { user: Profile };

export function PlatformProfilePage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;
  const roleLabel =
    state.status === 'authenticated' && state.context.platformRoles.includes('SUPER_ADMIN')
      ? 'Super Admin'
      : 'Platform Staff';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    avatarUrl: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const initials = useMemo(() => {
    const first = form.firstName.trim()[0] ?? '';
    const last = form.lastName.trim()[0] ?? '';
    const value = `${first}${last}`.toUpperCase();
    return value || 'SA';
  }, [form.firstName, form.lastName]);

  const syncForm = (user: Profile) => {
    setForm({
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      email: user.email ?? '',
      phone: user.phone ?? '',
      avatarUrl: user.avatarUrl ?? '',
    });
  };

  const loadProfile = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<ProfileResponse>('/platform/profile', {}, accessToken);
      setProfile(data.user);
      syncForm(data.user);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [accessToken]);

  const handleAvatarPick = () => {
    fileInputRef.current?.click();
  };

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccess(null);

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file.');
      event.target.value = '';
      return;
    }

    const maxSize = 1 * 1024 * 1024;
    if (file.size > maxSize) {
      setError('Image is too large. Please choose a photo under 1MB.');
      event.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, avatarUrl: reader.result }));
        setSuccess('Photo ready. Click save changes.');
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleSave = async () => {
    if (!accessToken) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim() || null,
        avatarUrl: form.avatarUrl.trim() || null,
      };
      const data = await apiRequest<ProfileResponse>(
        '/platform/profile',
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
        accessToken
      );
      setProfile(data.user);
      syncForm(data.user);
      setSuccess('Profile updated.');
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading profile...</h3>
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="panel">
        <h3>Profile not available</h3>
        <p className="muted">Sign in again or contact support.</p>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="panel">
        <div className="panel-head">
          <h4>Profile settings</h4>
          <span className="pill">{roleLabel}</span>
        </div>

        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-stack">
          <div className="form-section profile-photo">
            <div className="form-section-title">Profile photo</div>
            <div className="profile-row">
              <div className="profile-avatar">
                {form.avatarUrl ? <img src={form.avatarUrl} alt="Profile" /> : initials}
                <button
                  className="avatar-edit"
                  type="button"
                  onClick={handleAvatarPick}
                  title="Upload profile photo"
                >
                  <Pencil size={16} />
                </button>
              </div>
              <div className="profile-fields">
                <input
                  ref={fileInputRef}
                  className="input"
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarChange}
                  style={{ display: 'none' }}
                />
                <div className="hint">Click the pencil icon to upload a square photo.</div>
              </div>
            </div>
          </div>

          <div className="form-section">
            <div className="form-section-title">Account details</div>
            <div className="form-grid">
              <label className="field">
                <span>First name</span>
                <input
                  className="input"
                  value={form.firstName}
                  onChange={(event) => setForm({ ...form, firstName: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Last name</span>
                <input
                  className="input"
                  value={form.lastName}
                  onChange={(event) => setForm({ ...form, lastName: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input className="input" value={form.email} readOnly />
              </label>
              <label className="field">
                <span>Phone</span>
                <input
                  className="input"
                  value={form.phone}
                  onChange={(event) => setForm({ ...form, phone: event.target.value })}
                  placeholder="+1 555 000 0000"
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
