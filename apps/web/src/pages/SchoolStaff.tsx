import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type StaffRole = 'BRANCH_ADMIN' | 'ADMISSION' | 'ACCOUNTANT' | 'TEACHER';
type UserStatus = 'ACTIVE' | 'DISABLED' | 'INVITED';

type BranchOption = {
  id: string;
  name: string;
  code: string;
};

type StaffItem = {
  assignmentId: string;
  role: StaffRole;
  createdAt: string;
  branch: {
    id: string;
    name: string;
    code: string;
    isActive: boolean;
  } | null;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    status: UserStatus;
    teacherProfile?: { id: string; staffNo?: string | null; status: 'ACTIVE' | 'INACTIVE' } | null;
  };
};

type StaffResponse = { staff: StaffItem[] };

const ROLE_LABELS: Record<StaffRole, string> = {
  BRANCH_ADMIN: 'Branch Admin',
  ADMISSION: 'Admission',
  ACCOUNTANT: 'Accountant',
  TEACHER: 'Teacher',
};

const roleOptions: StaffRole[] = ['BRANCH_ADMIN', 'ADMISSION', 'ACCOUNTANT', 'TEACHER'];

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function SchoolStaffPage({
  branches,
  selectedBranchId,
}: {
  branches: BranchOption[];
  selectedBranchId: string | null;
}) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    role: 'BRANCH_ADMIN' as StaffRole,
    branchId: selectedBranchId ?? branches[0]?.id ?? '',
    staffNo: '',
  });

  const [editing, setEditing] = useState<StaffItem | null>(null);
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    role: 'BRANCH_ADMIN' as StaffRole,
    branchId: selectedBranchId ?? branches[0]?.id ?? '',
    staffNo: '',
    status: 'ACTIVE' as UserStatus,
  });

  useEffect(() => {
    if (!createForm.branchId) {
      setCreateForm((prev) => ({ ...prev, branchId: selectedBranchId ?? branches[0]?.id ?? '' }));
    }
  }, [createForm.branchId, selectedBranchId, branches]);

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<StaffResponse>('/tenants/me/staff', {}, accessToken);
      setStaff(data.staff);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load school staff');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken]);

  const stats = useMemo(() => {
    const active = staff.filter((item) => item.user.status === 'ACTIVE').length;
    const teachers = staff.filter((item) => item.role === 'TEACHER').length;
    const branchAdmins = staff.filter((item) => item.role === 'BRANCH_ADMIN').length;
    return { total: staff.length, active, teachers, branchAdmins };
  }, [staff]);

  const resetCreate = () => {
    setCreateForm({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      password: '',
      role: 'BRANCH_ADMIN',
      branchId: selectedBranchId ?? branches[0]?.id ?? '',
      staffNo: '',
    });
  };

  const handleCreate = async () => {
    if (!accessToken) return;
    if (!createForm.branchId) {
      setError('Select a branch.');
      return;
    }
    if (!createForm.firstName.trim() || !createForm.lastName.trim()) {
      setError('First and last name are required.');
      return;
    }
    if (!createForm.email.trim() || !createForm.password.trim()) {
      setError('Email and password are required.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(
        '/tenants/me/staff',
        {
          method: 'POST',
          body: JSON.stringify({
            firstName: createForm.firstName.trim(),
            lastName: createForm.lastName.trim(),
            email: createForm.email.trim().toLowerCase(),
            phone: createForm.phone.trim() || undefined,
            password: createForm.password,
            role: createForm.role,
            branchId: createForm.branchId,
            staffNo: createForm.role === 'TEACHER' ? createForm.staffNo.trim() || undefined : undefined,
          }),
        },
        accessToken
      );
      resetCreate();
      setSuccess('Staff account created.');
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to create staff account');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: StaffItem) => {
    setEditing(item);
    setEditForm({
      firstName: item.user.firstName,
      lastName: item.user.lastName,
      email: item.user.email,
      phone: item.user.phone ?? '',
      password: '',
      role: item.role,
      branchId: item.branch?.id ?? selectedBranchId ?? branches[0]?.id ?? '',
      staffNo: item.user.teacherProfile?.staffNo ?? '',
      status: item.user.status,
    });
  };

  const handleUpdate = async () => {
    if (!accessToken || !editing) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(
        `/tenants/me/staff/${editing.assignmentId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            firstName: editForm.firstName.trim(),
            lastName: editForm.lastName.trim(),
            email: editForm.email.trim().toLowerCase(),
            phone: editForm.phone.trim() || null,
            password: editForm.password.trim() || undefined,
            role: editForm.role,
            branchId: editForm.branchId,
            staffNo: editForm.role === 'TEACHER' ? editForm.staffNo.trim() || null : null,
            status: editForm.status,
          }),
        },
        accessToken
      );
      setEditing(null);
      setSuccess('Staff account updated.');
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update staff account');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item: StaffItem) => {
    if (!accessToken) return;
    const nextStatus: UserStatus = item.user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    setError(null);
    try {
      await apiRequest(
        `/tenants/me/staff/${item.assignmentId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        },
        accessToken
      );
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update staff status');
    }
  };

  const handleDelete = async (item: StaffItem) => {
    if (!accessToken) return;
    const accepted = confirm(`Delete ${item.user.firstName} ${item.user.lastName} from ${ROLE_LABELS[item.role]}?`);
    if (!accepted) return;
    setError(null);
    try {
      await apiRequest(`/tenants/me/staff/${item.assignmentId}`, { method: 'DELETE' }, accessToken);
      if (editing?.assignmentId === item.assignmentId) {
        setEditing(null);
      }
      await load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to delete staff assignment');
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading school staff...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Staff accounts</p>
          <h3>{stats.total}</h3>
          <span className="muted">Managed by School Admin</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Active</p>
          <h3>{stats.active}</h3>
          <span className="muted">Can access system</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Teachers</p>
          <h3>{stats.teachers}</h3>
          <span className="muted">Teaching workforce</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Branch admins</p>
          <h3>{stats.branchAdmins}</h3>
          <span className="muted">Branch operations</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Staff management</h4>
          <span className="pill">School Admin</span>
        </div>
        {error ? <div className="error">{error}</div> : null}
        {success ? <div className="hint">{success}</div> : null}

        <div className="form-section">
          <div className="form-section-title">Create staff account</div>
          <div className="form-grid">
            <label className="field">
              <span>First name</span>
              <input
                className="input"
                value={createForm.firstName}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, firstName: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Last name</span>
              <input
                className="input"
                value={createForm.lastName}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, lastName: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Email</span>
              <input
                className="input"
                type="email"
                value={createForm.email}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, email: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Phone</span>
              <input
                className="input"
                value={createForm.phone}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, phone: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                className="input"
                type="password"
                value={createForm.password}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, password: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Role</span>
              <select
                className="select"
                value={createForm.role}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, role: event.target.value as StaffRole }))}
              >
                {roleOptions.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Branch</span>
              <select
                className="select"
                value={createForm.branchId}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, branchId: event.target.value }))}
              >
                <option value="">Select branch</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
            {createForm.role === 'TEACHER' ? (
              <label className="field">
                <span>Staff number</span>
                <input
                  className="input"
                  value={createForm.staffNo}
                  onChange={(event) => setCreateForm((prev) => ({ ...prev, staffNo: event.target.value }))}
                />
              </label>
            ) : null}
          </div>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleCreate} disabled={saving}>
              {saving ? 'Creating...' : 'Create staff'}
            </button>
          </div>
        </div>

        {editing ? (
          <div className="form-section">
            <div className="form-section-title">Edit staff account</div>
            <div className="form-grid">
              <label className="field">
                <span>First name</span>
                <input
                  className="input"
                  value={editForm.firstName}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, firstName: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Last name</span>
                <input
                  className="input"
                  value={editForm.lastName}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, lastName: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  className="input"
                  value={editForm.email}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, email: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Phone</span>
                <input
                  className="input"
                  value={editForm.phone}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, phone: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>New password (optional)</span>
                <input
                  className="input"
                  type="password"
                  value={editForm.password}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, password: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Role</span>
                <select
                  className="select"
                  value={editForm.role}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, role: event.target.value as StaffRole }))}
                >
                  {roleOptions.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Branch</span>
                <select
                  className="select"
                  value={editForm.branchId}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, branchId: event.target.value }))}
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>
              {editForm.role === 'TEACHER' ? (
                <label className="field">
                  <span>Staff number</span>
                  <input
                    className="input"
                    value={editForm.staffNo}
                    onChange={(event) => setEditForm((prev) => ({ ...prev, staffNo: event.target.value }))}
                  />
                </label>
              ) : null}
              <label className="field">
                <span>Status</span>
                <select
                  className="select"
                  value={editForm.status}
                  onChange={(event) => setEditForm((prev) => ({ ...prev, status: event.target.value as UserStatus }))}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="DISABLED">Disabled</option>
                  <option value="INVITED">Invited</option>
                </select>
              </label>
            </div>
            <div className="form-actions">
              <button className="primary-button" type="button" onClick={handleUpdate} disabled={saving}>
                {saving ? 'Saving...' : 'Save changes'}
              </button>
              <button className="ghost-button" type="button" onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="table">
          {staff.map((item) => (
            <div key={item.assignmentId} className="table-row compact">
              <div>
                <strong>
                  {item.user.firstName} {item.user.lastName}
                </strong>
                <div className="muted">
                  {item.user.email} - {ROLE_LABELS[item.role]}
                </div>
              </div>
              <div className="muted">{item.branch?.name ?? '-'}</div>
              <div>
                <span className={item.user.status === 'ACTIVE' ? 'status active' : 'status inactive'}>
                  {item.user.status}
                </span>
              </div>
              <div className="row-actions">
                <button className="ghost-button" type="button" onClick={() => startEdit(item)}>
                  Edit
                </button>
                <button className="ghost-button" type="button" onClick={() => handleToggleStatus(item)}>
                  {item.user.status === 'ACTIVE' ? 'Disable' : 'Activate'}
                </button>
                <button className="ghost-button danger" type="button" onClick={() => handleDelete(item)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
          {staff.length === 0 ? <div className="muted">No staff accounts yet.</div> : null}
        </div>

        <div className="muted">Last updated: {staff[0] ? formatDate(staff[0].createdAt) : '-'}</div>
      </section>
    </div>
  );
}
