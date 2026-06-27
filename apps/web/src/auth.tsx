import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiRequest, type ApiError } from './api';

export type RoleId =
  | 'SUPER_ADMIN'
  | 'PLATFORM_STAFF'
  | 'SCHOOL_ADMIN'
  | 'BRANCH_ADMIN'
  | 'ADMISSION'
  | 'ACCOUNTANT'
  | 'EXAM_CONTROLLER'
  | 'TEACHER'
  | 'STUDENT'
  | 'PARENT';

export type LoginPayload = {
  email: string;
  password: string;
  tenantId?: string;
  branchId?: string;
};

export type AuthUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
};

export type AuthContextPayload = {
  tenantId?: string | null;
  branchId?: string | null;
  tenantRoles: RoleId[];
  platformRoles: RoleId[];
  isPlatformAdmin: boolean;
};

export type AuthMembership = {
  tenantId: string;
  branchId: string | null;
  role: RoleId;
};

type LoginResponse = {
  user: AuthUser;
  context: AuthContextPayload;
  tokens: { accessToken: string; refreshToken: string };
};

type AuthState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'needsTenant'; memberships: AuthMembership[]; pending: LoginPayload }
  | {
      status: 'authenticated';
      user: AuthUser;
      tokens: { accessToken: string; refreshToken: string };
      context: AuthContextPayload;
    };

type AuthContextValue = {
  state: AuthState;
  login: (payload: LoginPayload) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const STORAGE_KEY = 'khaliilschool.auth';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  const persist = useCallback((data: LoginResponse) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, []);

  const clear = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  const login = useCallback(
    async (payload: LoginPayload) => {
      try {
        const data = await apiRequest<LoginResponse>('/auth/login', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        persist(data);
        setState({
          status: 'authenticated',
          user: data.user,
          tokens: data.tokens,
          context: data.context,
        });
      } catch (error) {
        const apiError = error as ApiError;
        if (apiError.status === 400 && (apiError.data as { memberships?: AuthMembership[] })?.memberships) {
          const memberships = (apiError.data as { memberships: AuthMembership[] }).memberships;
          setState({ status: 'needsTenant', memberships, pending: payload });
          return;
        }
        setState({ status: 'unauthenticated' });
        throw error;
      }
    },
    [persist]
  );

  const logout = useCallback(() => {
    clear();
    setState({ status: 'unauthenticated' });
  }, [clear]);

  const refreshMe = useCallback(async () => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      setState({ status: 'unauthenticated' });
      return;
    }
    try {
      const stored = JSON.parse(raw) as LoginResponse;
      const me = await apiRequest<{ user: AuthUser; auth: AuthContextPayload }>(
        '/auth/me',
        {},
        stored.tokens.accessToken
      );
      setState({
        status: 'authenticated',
        user: me.user,
        tokens: stored.tokens,
        context: me.auth,
      });
    } catch {
      clear();
      setState({ status: 'unauthenticated' });
    }
  }, [clear]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const value = useMemo(() => ({ state, login, logout, refreshMe }), [state, login, logout, refreshMe]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
