import { useEffect, useMemo, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import {
  ClipboardCheck,
  LayoutDashboard,
  Wallet,
  UserPlus,
  School,
  BookOpen,
  BadgeCheck,
  LogOut,
  Users,
  FileText,
  CalendarRange,
  ChartBar,
  GraduationCap,
  HeartHandshake,
  AlertTriangle,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle,
} from 'lucide-react';
import { BrandProvider, buildBrandFromTenant, platformBrand, schoolAccessBrand, useBrand } from './brand';
import { AuthProvider, useAuth, type RoleId } from './auth';
import { LoginPage } from './pages/Login';
import { PlatformOverview } from './pages/PlatformOverview';
import { PlatformPlansPage } from './pages/PlatformPlans';
import { PlatformSchoolsPage } from './pages/PlatformSchools';
import { PlatformStaffPage } from './pages/PlatformStaff';
import { PlatformSubscriptionsPage } from './pages/PlatformSubscriptions';
import { PlatformBillingPage } from './pages/PlatformBilling';
import { PlatformProfilePage } from './pages/PlatformProfile';
import { PlatformSchoolAdminsPage } from './pages/PlatformSchoolAdmins';
import { SchoolOverview } from './pages/SchoolOverview';
import { SchoolSettingsPage } from './pages/SchoolSettings';
import { SchoolBranchesPage } from './pages/SchoolBranches';
import { SchoolAdmissionsPage } from './pages/SchoolAdmissions';
import { SchoolFinancePage } from './pages/SchoolFinance';
import { SchoolExamsPage } from './pages/SchoolExams';
import { SchoolStaffPage } from './pages/SchoolStaff';
import { SchoolAcademicYearsPage } from './pages/SchoolAcademicYears';
import { SchoolReportsPage } from './pages/SchoolReports';
import { SchoolStudentsPage } from './pages/SchoolStudents';
import { SchoolParentsPage } from './pages/SchoolParents';
import { SchoolApprovalsPage } from './pages/SchoolApprovals';
import { BranchClassesPage } from './pages/BranchClasses';
import { BranchSubjectsPage } from './pages/BranchSubjects';
import { BranchAssignmentsPage } from './pages/BranchAssignments';
import { BranchTimetablePage } from './pages/BranchTimetable';
import { BranchReportsPage } from './pages/BranchReports';
import { BranchOverviewPage } from './pages/BranchOverview';
import { BranchSettingsPage } from './pages/BranchSettings';
import { apiRequest } from './api';

const ROLE_LABELS: Record<RoleId, string> = {
  SUPER_ADMIN: 'Super Admin',
  PLATFORM_STAFF: 'Platform Staff',
  SCHOOL_ADMIN: 'School Admin',
  BRANCH_ADMIN: 'Branch Admin',
  ADMISSION: 'Admission',
  ACCOUNTANT: 'Accountant',
  EXAM_CONTROLLER: 'Exam Controller',
  TEACHER: 'Teacher',
  STUDENT: 'Student',
  PARENT: 'Parent',
};

type NavItem = {
  label: string;
  path: string;
  icon: JSX.Element;
  roles: RoleId[];
};

const navItems: NavItem[] = [
  {
    label: 'Overview',
    path: '/',
    icon: <LayoutDashboard size={18} />,
    roles: ['SUPER_ADMIN', 'PLATFORM_STAFF'],
  },
  {
    label: 'Dashboard',
    path: '/',
    icon: <LayoutDashboard size={18} />,
    roles: ['SCHOOL_ADMIN', 'BRANCH_ADMIN', 'ADMISSION', 'ACCOUNTANT', 'EXAM_CONTROLLER', 'TEACHER', 'STUDENT', 'PARENT'],
  },
  {
    label: 'School Settings',
    path: '/school/settings',
    icon: <BadgeCheck size={18} />,
    roles: ['SCHOOL_ADMIN'],
  },
  {
    label: 'Branches',
    path: '/school/branches',
    icon: <School size={18} />,
    roles: ['SCHOOL_ADMIN'],
  },
  {
    label: 'Staff',
    path: '/school/staff',
    icon: <Users size={18} />,
    roles: ['SCHOOL_ADMIN'],
  },
  {
    label: 'Students',
    path: '/school/students',
    icon: <GraduationCap size={18} />,
    roles: ['SCHOOL_ADMIN'],
  },
  {
    label: 'Parents',
    path: '/school/parents',
    icon: <HeartHandshake size={18} />,
    roles: ['SCHOOL_ADMIN'],
  },
  {
    label: 'Academic Year',
    path: '/school/academic-years',
    icon: <CalendarRange size={18} />,
    roles: ['SCHOOL_ADMIN'],
  },
  {
    label: 'Reports',
    path: '/school/reports',
    icon: <ChartBar size={18} />,
    roles: ['SCHOOL_ADMIN'],
  },
  {
    label: 'Approvals',
    path: '/school/approvals',
    icon: <AlertTriangle size={18} />,
    roles: ['SCHOOL_ADMIN'],
  },
  {
    label: 'Schools',
    path: '/platform/schools',
    icon: <School size={18} />,
    roles: ['SUPER_ADMIN', 'PLATFORM_STAFF'],
  },
  {
    label: 'Plans',
    path: '/platform/plans',
    icon: <Wallet size={18} />,
    roles: ['SUPER_ADMIN', 'PLATFORM_STAFF'],
  },
  {
    label: 'Subscriptions',
    path: '/platform/subscriptions',
    icon: <ClipboardCheck size={18} />,
    roles: ['SUPER_ADMIN', 'PLATFORM_STAFF'],
  },
  {
    label: 'Billing',
    path: '/platform/billing',
    icon: <FileText size={18} />,
    roles: ['SUPER_ADMIN', 'PLATFORM_STAFF'],
  },
  {
    label: 'Platform Staff',
    path: '/platform/staff',
    icon: <Users size={18} />,
    roles: ['SUPER_ADMIN'],
  },
  {
    label: 'School Admins',
    path: '/platform/school-admins',
    icon: <Users size={18} />,
    roles: ['SUPER_ADMIN'],
  },
  {
    label: 'Profile',
    path: '/platform/profile',
    icon: <UserCircle size={18} />,
    roles: ['SUPER_ADMIN', 'PLATFORM_STAFF'],
  },
  {
    label: 'Admissions',
    path: '/admissions',
    icon: <UserPlus size={18} />,
    roles: ['ADMISSION'],
  },
  {
    label: 'Classes',
    path: '/branch/classes',
    icon: <BookOpen size={18} />,
    roles: ['BRANCH_ADMIN'],
  },
  {
    label: 'Branch Settings',
    path: '/branch/settings',
    icon: <BadgeCheck size={18} />,
    roles: ['BRANCH_ADMIN'],
  },
  {
    label: 'Subjects',
    path: '/branch/subjects',
    icon: <FileText size={18} />,
    roles: ['BRANCH_ADMIN'],
  },
  {
    label: 'Assignments',
    path: '/branch/assignments',
    icon: <Users size={18} />,
    roles: ['BRANCH_ADMIN'],
  },
  {
    label: 'Timetable',
    path: '/branch/timetable',
    icon: <CalendarRange size={18} />,
    roles: ['BRANCH_ADMIN'],
  },
  {
    label: 'Branch Reports',
    path: '/branch/reports',
    icon: <ChartBar size={18} />,
    roles: ['BRANCH_ADMIN'],
  },
  {
    label: 'Finance',
    path: '/finance',
    icon: <Wallet size={18} />,
    roles: ['BRANCH_ADMIN', 'ACCOUNTANT'],
  },
  {
    label: 'Exams',
    path: '/exams',
    icon: <ClipboardCheck size={18} />,
    roles: ['SCHOOL_ADMIN', 'BRANCH_ADMIN', 'EXAM_CONTROLLER', 'TEACHER'],
  },
];

type TenantResponse = {
  tenant: {
    id: string;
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
    branches: { id: string; name: string; code: string }[];
  } | null;
};

const PLATFORM_THEME_KEY = 'khaliil-theme-platform';
const SCHOOL_THEME_KEY_PREFIX = 'khaliil-theme-tenant-';
const SCHOOL_ACCESS_THEME_KEY = 'khaliil-theme-school-access';

function readThemeFromStorage(key: string): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem(key);
  return saved === 'dark' || saved === 'light' ? saved : 'light';
}

function AccessDenied() {
  return (
    <section className="panel">
      <div className="panel-head">
        <h4>Access denied</h4>
        <span className="pill">Role guard</span>
      </div>
      <p className="muted">This page is not available for your current role.</p>
    </section>
  );
}

function RouteRoleGuard({ role, allowed, children }: { role: RoleId; allowed: RoleId[]; children: JSX.Element }) {
  if (!allowed.includes(role)) {
    return <AccessDenied />;
  }
  return children;
}

function AppShell() {
  const { state, logout } = useAuth();
  const { brand, setBrand } = useBrand();
  const [tenant, setTenant] = useState<TenantResponse['tenant']>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [role, setRole] = useState<RoleId>('SCHOOL_ADMIN');
  const [tenantLoading, setTenantLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  const authState = state.status === 'authenticated' ? state : null;

  const availableRoles = useMemo(() => {
    if (!authState) return [];
    const roleSet = new Set<RoleId>();
    authState.context.platformRoles.forEach((item) => roleSet.add(item));
    authState.context.tenantRoles.forEach((item) => roleSet.add(item));
    return Array.from(roleSet);
  }, [authState]);
  const isPlatformRole = role === 'SUPER_ADMIN' || role === 'PLATFORM_STAFF';
  const themeStorageKey = useMemo(
    () => (isPlatformRole ? PLATFORM_THEME_KEY : tenant?.id ? `${SCHOOL_THEME_KEY_PREFIX}${tenant.id}` : SCHOOL_ACCESS_THEME_KEY),
    [isPlatformRole, tenant?.id]
  );

  useEffect(() => {
    if (!authState) return;
    if (availableRoles.length === 0) return;
    if (!availableRoles.includes(role)) {
      setRole(availableRoles[0]);
    }
  }, [availableRoles, authState, role]);

  useEffect(() => {
    if (!authState) return;
    const load = async () => {
      setTenantLoading(true);
      if (!authState.context.tenantId) {
        setTenant(null);
        setBranchId(null);
        setTenantLoading(false);
        return;
      }
      try {
        const data = await apiRequest<TenantResponse>('/tenants/me', {}, authState.tokens.accessToken);
        setTenant(data.tenant);
        if (data.tenant) {
          const preferred = authState.context.branchId ?? data.tenant.branches[0]?.id ?? null;
          setBranchId(preferred);
        }
      } catch {
        setTenant(null);
      } finally {
        setTenantLoading(false);
      }
    };
    load();
  }, [authState]);

  useEffect(() => {
    if (isPlatformRole) {
      setBrand(platformBrand);
      return;
    }
    if (tenant) {
      setBrand(buildBrandFromTenant(tenant.brand, tenant.name));
      return;
    }
    setBrand(schoolAccessBrand);
  }, [isPlatformRole, tenant, setBrand]);

  useEffect(() => {
    setTheme(readThemeFromStorage(themeStorageKey));
  }, [themeStorageKey]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(themeStorageKey, theme);
  }, [theme, themeStorageKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(max-width: 1024px)');
    const handle = () => {
      if (media.matches) {
        setSidebarOpen(false);
      }
    };
    handle();
    if (media.addEventListener) {
      media.addEventListener('change', handle);
      return () => media.removeEventListener('change', handle);
    }
    media.addListener(handle);
    return () => media.removeListener(handle);
  }, []);

  const branches = tenant?.branches ?? [];
  const activeBranch = branches.find((branch) => branch.id === branchId) ?? branches[0];
  const branchLabel = activeBranch?.name ?? 'All branches';

  const allowedNav = useMemo(
    () => navItems.filter((item) => item.roles.some((itemRole) => itemRole === role)),
    [role]
  );

  if (tenantLoading) {
    return <LoadingScreen />;
  }

  return (
    <div className={`app-shell ${sidebarOpen ? 'sidebar-open' : 'sidebar-collapsed'}`}>
      <aside className={isPlatformRole ? 'sidebar sidebar-platform' : 'sidebar sidebar-tenant'}>
        <div className="brand-card">
          <div className="brand-logo">
            {brand.logoUrl ? <img src={brand.logoUrl} alt={brand.name} /> : <span>{brand.logo}</span>}
          </div>
          <div>
            <div className="brand-name">{brand.name}</div>
            <div className="brand-sub">{isPlatformRole ? 'Platform owner console' : 'School workspace'}</div>
          </div>
        </div>

        <nav className="nav">
          {allowedNav.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => {
                if (window.matchMedia('(max-width: 1024px)').matches) {
                  setSidebarOpen(false);
                }
              }}
              className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button className="secondary-button" onClick={logout}>
            <LogOut size={16} />
            <span className="nav-label">Logout</span>
          </button>
        </div>
      </aside>

      <div
        className={sidebarOpen ? 'sidebar-backdrop show' : 'sidebar-backdrop'}
        onClick={() => setSidebarOpen(false)}
      />

      <main className="main">
        <header className="topbar page-header">
          <div className="topbar-left">
            <button
              className="icon-button"
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
              title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            >
              {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
            </button>
            <div>
              <p className="eyebrow">Welcome back</p>
              <h1>{isPlatformRole ? 'Platform Overview' : 'Command Center'}</h1>
            </div>
          </div>
          <div className="topbar-actions">
            {!isPlatformRole ? (
              <>
                <div className="stacked-select">
                  <label>Role</label>
                  <select
                    className="select"
                    value={role}
                    onChange={(event) => setRole(event.target.value as RoleId)}
                  >
                    {availableRoles.map((option) => (
                      <option key={option} value={option}>
                        {ROLE_LABELS[option]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="stacked-select">
                  <label>Branch</label>
                  <select
                    className="select"
                    value={branchId ?? ''}
                    onChange={(event) => setBranchId(event.target.value)}
                  >
                    {branches.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div className="role-group">
                <div className="role-pill">{ROLE_LABELS[role]}</div>
                <button
                  className="icon-button"
                  type="button"
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                >
                  {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                </button>
              </div>
            )}
          </div>
        </header>

        <section className="page">
          <Routes>
            <Route path="/" element={<Dashboard branch={branchLabel} role={role} selectedBranchId={branchId} />} />
            <Route
              path="/platform"
              element={
                <RouteRoleGuard role={role} allowed={['SUPER_ADMIN', 'PLATFORM_STAFF']}>
                  <PlatformSchoolsPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/platform/schools"
              element={
                <RouteRoleGuard role={role} allowed={['SUPER_ADMIN', 'PLATFORM_STAFF']}>
                  <PlatformSchoolsPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/platform/plans"
              element={
                <RouteRoleGuard role={role} allowed={['SUPER_ADMIN', 'PLATFORM_STAFF']}>
                  <PlatformPlansPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/platform/subscriptions"
              element={
                <RouteRoleGuard role={role} allowed={['SUPER_ADMIN', 'PLATFORM_STAFF']}>
                  <PlatformSubscriptionsPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/platform/billing"
              element={
                <RouteRoleGuard role={role} allowed={['SUPER_ADMIN', 'PLATFORM_STAFF']}>
                  <PlatformBillingPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/platform/staff"
              element={
                <RouteRoleGuard role={role} allowed={['SUPER_ADMIN']}>
                  <PlatformStaffPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/platform/school-admins"
              element={
                <RouteRoleGuard role={role} allowed={['SUPER_ADMIN']}>
                  <PlatformSchoolAdminsPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/platform/profile"
              element={
                <RouteRoleGuard role={role} allowed={['SUPER_ADMIN', 'PLATFORM_STAFF']}>
                  <PlatformProfilePage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/school/settings"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN']}>
                  <SchoolSettingsPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/school/branches"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN']}>
                  <SchoolBranchesPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/school/staff"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN']}>
                  <SchoolStaffPage branches={branches} selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/school/students"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN']}>
                  <SchoolStudentsPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/school/parents"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN']}>
                  <SchoolParentsPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/school/academic-years"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN']}>
                  <SchoolAcademicYearsPage />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/school/reports"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN']}>
                  <SchoolReportsPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/school/approvals"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN']}>
                  <SchoolApprovalsPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/admissions"
              element={
                <RouteRoleGuard role={role} allowed={['ADMISSION']}>
                  <SchoolAdmissionsPage selectedBranchId={branchId} branches={branches} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/finance"
              element={
                <RouteRoleGuard role={role} allowed={['BRANCH_ADMIN', 'ACCOUNTANT']}>
                  <SchoolFinancePage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/branch/academics"
              element={
                <RouteRoleGuard role={role} allowed={['BRANCH_ADMIN']}>
                  <BranchClassesPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/branch/classes"
              element={
                <RouteRoleGuard role={role} allowed={['BRANCH_ADMIN']}>
                  <BranchClassesPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/branch/subjects"
              element={
                <RouteRoleGuard role={role} allowed={['BRANCH_ADMIN']}>
                  <BranchSubjectsPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/branch/settings"
              element={
                <RouteRoleGuard role={role} allowed={['BRANCH_ADMIN']}>
                  <BranchSettingsPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/branch/assignments"
              element={
                <RouteRoleGuard role={role} allowed={['BRANCH_ADMIN']}>
                  <BranchAssignmentsPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/branch/timetable"
              element={
                <RouteRoleGuard role={role} allowed={['BRANCH_ADMIN']}>
                  <BranchTimetablePage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/branch/reports"
              element={
                <RouteRoleGuard role={role} allowed={['BRANCH_ADMIN']}>
                  <BranchReportsPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route
              path="/exams"
              element={
                <RouteRoleGuard role={role} allowed={['SCHOOL_ADMIN', 'BRANCH_ADMIN', 'EXAM_CONTROLLER', 'TEACHER']}>
                  <SchoolExamsPage selectedBranchId={branchId} />
                </RouteRoleGuard>
              }
            />
            <Route path="*" element={<Dashboard branch={branchLabel} role={role} selectedBranchId={branchId} />} />
          </Routes>
        </section>
      </main>
    </div>
  );
}

function Dashboard({
  branch,
  role,
  selectedBranchId,
}: {
  branch: string;
  role: RoleId;
  selectedBranchId: string | null;
}) {
  if (role === 'SUPER_ADMIN' || role === 'PLATFORM_STAFF') {
    return <PlatformOverview />;
  }
  if (role === 'SCHOOL_ADMIN') {
    return <SchoolOverview />;
  }
  if (role === 'BRANCH_ADMIN') {
    return <BranchOverviewPage selectedBranchId={selectedBranchId} branchName={branch} />;
  }
  return (
    <div className="grid">
      <section className="hero-card">
        <div>
          <p className="eyebrow">Active branch</p>
          <h2>{branch}</h2>
          <p className="muted">
            Enrollment, finance, and exam highlights for the branch.
          </p>
          <div className="chip-row">
            <span className="chip">
              <School size={14} /> 3 campuses
            </span>
            <span className="chip">
              <BookOpen size={14} /> 48 classes
            </span>
            <span className="chip">
              <BadgeCheck size={14} /> 94% attendance
            </span>
          </div>
        </div>
        <div className="hero-panel">
          <div>
            <p className="eyebrow">Today</p>
            <h3>24 Feb</h3>
          </div>
          <div>
            <p className="eyebrow">Next event</p>
            <h4>Science Fair</h4>
            <span className="muted">10:30 AM - Auditorium</span>
          </div>
        </div>
      </section>

      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Admissions</p>
          <h3>128</h3>
          <span className="muted">27 pending review</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Revenue</p>
          <h3>$82.4k</h3>
          <span className="muted">+12% vs last month</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Exam readiness</p>
          <h3>86%</h3>
          <span className="muted">4 classes behind schedule</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Teacher load</p>
          <h3>21 hrs</h3>
          <span className="muted">Average weekly workload</span>
        </div>
      </section>

      <section className="panel-grid">
        <div className="panel">
          <div className="panel-head">
            <h4>Upcoming deadlines</h4>
            <span className="pill">This week</span>
          </div>
          <ul className="list">
            <li>
              <span>Report card approvals</span>
              <span className="muted">Tue</span>
            </li>
            <li>
              <span>Staff payroll review</span>
              <span className="muted">Wed</span>
            </li>
            <li>
              <span>Midterm exam briefing</span>
              <span className="muted">Thu</span>
            </li>
          </ul>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h4>Branch pulse</h4>
            <span className="pill">Live</span>
          </div>
          <div className="pulse">
            <div>
              <p className="eyebrow">Check-in time</p>
              <h4>08:10 AM</h4>
            </div>
            <div>
              <p className="eyebrow">Incident reports</p>
              <h4>2 flagged</h4>
            </div>
            <div>
              <p className="eyebrow">Next bus arrival</p>
              <h4>08:35 AM</h4>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Admissions() {
  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">New applicants</p>
          <h3>46</h3>
          <span className="muted">7 awaiting documents</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Interview slots</p>
          <h3>18</h3>
          <span className="muted">Next slot in 2 days</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Conversion</p>
          <h3>62%</h3>
          <span className="muted">+4% this term</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Pipeline</h4>
          <span className="pill">Branch level</span>
        </div>
        <div className="pipeline">
          {[
            { stage: 'Applied', count: 24 },
            { stage: 'Screening', count: 11 },
            { stage: 'Interview', count: 7 },
            { stage: 'Approved', count: 4 },
          ].map((item) => (
            <div key={item.stage} className="pipeline-card">
              <p className="eyebrow">{item.stage}</p>
              <h3>{item.count}</h3>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Next actions</h4>
          <span className="pill">Today</span>
        </div>
        <ul className="list">
          <li>
            <span>Follow up with 5 guardians</span>
            <span className="muted">11:00 AM</span>
          </li>
          <li>
            <span>Verify grade 7 transfer files</span>
            <span className="muted">01:30 PM</span>
          </li>
          <li>
            <span>Confirm entrance test venue</span>
            <span className="muted">03:00 PM</span>
          </li>
        </ul>
      </section>
    </div>
  );
}

function Finance() {
  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Collections</p>
          <h3>$214k</h3>
          <span className="muted">92% of target</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Outstanding</p>
          <h3>$18.6k</h3>
          <span className="muted">12 invoices overdue</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Daily cash</p>
          <h3>$4.2k</h3>
          <span className="muted">Cumulative today</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Recent payments</h4>
          <span className="pill">Live</span>
        </div>
        <ul className="list">
          <li>
            <span>INV-1042 - Grade 6</span>
            <span className="muted">$540 - Card</span>
          </li>
          <li>
            <span>INV-1038 - Grade 2</span>
            <span className="muted">$320 - Cash</span>
          </li>
          <li>
            <span>INV-1035 - Grade 9</span>
            <span className="muted">$880 - Transfer</span>
          </li>
        </ul>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Fee categories</h4>
          <span className="pill">Term 2</span>
        </div>
        <div className="pipeline">
          {[
            { stage: 'Tuition', count: '$120k' },
            { stage: 'Transport', count: '$32k' },
            { stage: 'Meals', count: '$24k' },
            { stage: 'Activities', count: '$18k' },
          ].map((item) => (
            <div key={item.stage} className="pipeline-card">
              <p className="eyebrow">{item.stage}</p>
              <h3>{item.count}</h3>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Exams() {
  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Upcoming exams</p>
          <h3>6</h3>
          <span className="muted">2 publish this week</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Scripts marked</p>
          <h3>74%</h3>
          <span className="muted">312 pending</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Moderation</p>
          <h3>19</h3>
          <span className="muted">Subjects to review</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Exam calendar</h4>
          <span className="pill">Midterm</span>
        </div>
        <ul className="list">
          <li>
            <span>Math - Grade 7</span>
            <span className="muted">Mon - 9:00 AM</span>
          </li>
          <li>
            <span>Physics - Grade 10</span>
            <span className="muted">Tue - 10:30 AM</span>
          </li>
          <li>
            <span>History - Grade 8</span>
            <span className="muted">Wed - 8:30 AM</span>
          </li>
        </ul>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Operations tracker</h4>
          <span className="pill">Live</span>
        </div>
        <div className="pulse">
          <div>
            <p className="eyebrow">Room readiness</p>
            <h4>98%</h4>
          </div>
          <div>
            <p className="eyebrow">Invigilators</p>
            <h4>42 assigned</h4>
          </div>
          <div>
            <p className="eyebrow">Timetable check</p>
            <h4>Complete</h4>
          </div>
        </div>
      </section>
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="auth-screen">
      <div className="auth-card">
        <p className="eyebrow">Loading</p>
        <h1>Preparing your workspace</h1>
        <p className="muted">Fetching tenant, brand, and branch context...</p>
      </div>
    </div>
  );
}

function AppContent() {
  const { state } = useAuth();

  if (state.status === 'loading') {
    return <LoadingScreen />;
  }

  if (state.status === 'unauthenticated' || state.status === 'needsTenant') {
    return <LoginPage />;
  }

  return <AppShell />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrandProvider>
        <BrowserRouter>
          <AppContent />
        </BrowserRouter>
      </BrandProvider>
    </AuthProvider>
  );
}
