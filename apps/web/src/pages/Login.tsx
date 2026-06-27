import { useEffect, useMemo, useState } from 'react';
import { LineChart, Lock, School, ShieldCheck, Users } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { apiRequest, type ApiError } from '../api';
import { useAuth, type AuthMembership, type LoginPayload } from '../auth';
import { buildBrandFromTenant, platformBrand, schoolAccessBrand, useBrand } from '../brand';

const PLATFORM_THEME_KEY = 'khaliil-theme-platform';
const SCHOOL_ACCESS_THEME_KEY = 'khaliil-theme-school-access';

function readThemeFromStorage(key: string): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem(key);
  return saved === 'dark' || saved === 'light' ? saved : 'light';
}

export function LoginPage() {
  const { state, login } = useAuth();
  const { setBrand } = useBrand();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isLoading = state.status === 'loading';
  const isPlatformLogin = location.pathname.startsWith('/platform');

  useEffect(() => {
    const themeKey = isPlatformLogin ? PLATFORM_THEME_KEY : SCHOOL_ACCESS_THEME_KEY;
    document.documentElement.dataset.theme = readThemeFromStorage(themeKey);
  }, [isPlatformLogin]);

  useEffect(() => {
    let cancelled = false;

    const loadBrand = async () => {
      if (isPlatformLogin) {
        setBrand(platformBrand);
        return;
      }

      const tenantCode = new URLSearchParams(location.search).get('tenant')?.trim().toLowerCase();
      if (!tenantCode) {
        setBrand(schoolAccessBrand);
        return;
      }

      try {
        const data = await apiRequest<{
          tenant: {
            name: string;
            brand: {
              displayName?: string | null;
              logoUrl?: string | null;
              primaryColor?: string | null;
              secondaryColor?: string | null;
              accentColor?: string | null;
              backgroundColor?: string | null;
              textColor?: string | null;
            } | null;
          };
        }>(`/tenants/brand/${tenantCode}`);
        if (!cancelled) {
          setBrand(buildBrandFromTenant(data.tenant.brand, data.tenant.name));
        }
      } catch {
        if (!cancelled) {
          setBrand(schoolAccessBrand);
        }
      }
    };

    loadBrand();

    return () => {
      cancelled = true;
    };
  }, [isPlatformLogin, location.search, setBrand]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await login({ email, password });
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Login failed');
    }
  };

  const showTenantPicker = state.status === 'needsTenant';
  const pageTitle = isPlatformLogin ? 'Super Admin Login' : 'School and Tenant Login';
  const pageSummary = isPlatformLogin
    ? 'Platform control center access for managing schools, billing, subscriptions, and platform staff.'
    : 'Access school owner, branch team, teacher, and operations workspaces from one secure sign in.';
  const modeBadge = isPlatformLogin ? 'Platform Owner Access' : 'Tenant Access';
  const capabilities = isPlatformLogin
    ? [
        { icon: <School size={16} />, text: 'Manage schools, branches, and brand identity' },
        { icon: <LineChart size={16} />, text: 'Manage plans, subscriptions, and billing lifecycle' },
        { icon: <Users size={16} />, text: 'Control platform staff and school admin accounts' },
      ]
    : [
        { icon: <School size={16} />, text: 'Manage campus and branch daily operations' },
        { icon: <Users size={16} />, text: 'Coordinate school teams, teachers, and branch operations' },
        { icon: <ShieldCheck size={16} />, text: 'Use secure tenant-level access controls' },
      ];

  return (
    <div className="auth-screen">
      <div className="auth-card auth-card-wide">
        <div className="auth-layout">
          <section className="auth-side">
            <p className="eyebrow auth-kicker">Khaliil School</p>
            <h1>{pageTitle}</h1>
            <p className="auth-side-text">{pageSummary}</p>
            <ul className="auth-feature-list">
              {capabilities.map((item) => (
                <li key={item.text} className="auth-feature-item">
                  <span className="auth-feature-icon">{item.icon}</span>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="auth-panel">
            <div className="auth-mode-badge">{modeBadge}</div>
            <h2 className="auth-panel-title">Sign in securely</h2>
            <p className="muted auth-panel-copy">
              Enter your account email and password to continue.
            </p>

            {!showTenantPicker ? (
              <form className="auth-form" onSubmit={handleSubmit}>
                <label>
                  Email
                  <input
                    className="input"
                    type="email"
                    placeholder="you@domain.com"
                    value={email}
                    autoComplete="email"
                    required
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <label>
                  Password
                  <input
                    className="input"
                    type="password"
                    placeholder="Enter your password"
                    value={password}
                    autoComplete="current-password"
                    required
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
                {error ? <div className="error">{error}</div> : null}
                <button className="primary-button" type="submit" disabled={isLoading}>
                  <Lock size={16} />
                  {isLoading ? 'Signing in...' : 'Sign in'}
                </button>
              </form>
            ) : (
              <TenantChooser memberships={state.memberships} pending={state.pending} />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function TenantChooser({ memberships, pending }: { memberships: AuthMembership[]; pending: LoginPayload }) {
  const { login } = useAuth();
  const [selected, setSelected] = useState<AuthMembership | null>(memberships[0] ?? null);
  const [error, setError] = useState<string | null>(null);

  const options = useMemo(
    () =>
      memberships.map((membership) => ({
        id: `${membership.tenantId}-${membership.branchId ?? 'all'}-${membership.role}`,
        label: `${membership.role.replace(/_/g, ' ')} - ${membership.branchId ?? 'All branches'}`,
        membership,
      })),
    [memberships]
  );

  const handleContinue = async () => {
    if (!selected) return;
    setError(null);
    try {
      await login({
        ...pending,
        tenantId: selected.tenantId,
        branchId: selected.branchId ?? undefined,
      });
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Login failed');
    }
  };

  return (
    <div className="auth-form">
      <p className="muted">Select the tenant context to continue.</p>
      <div className="list">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={selected?.tenantId === option.membership.tenantId ? 'choice active' : 'choice'}
            onClick={() => setSelected(option.membership)}
          >
            <span>{option.label}</span>
          </button>
        ))}
      </div>
      {error ? <div className="error">{error}</div> : null}
      <button className="primary-button" type="button" onClick={handleContinue}>
        Continue
      </button>
    </div>
  );
}
