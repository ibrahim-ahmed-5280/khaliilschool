import { useEffect, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type StaffMember = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  roles: ('SUPER_ADMIN' | 'PLATFORM_STAFF')[];
  createdAt: string;
};

type StaffResponse = { staff: StaffMember[] };
type PlatformStaffRole = 'SUPER_ADMIN' | 'PLATFORM_STAFF';

export function PlatformStaffPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [newStaff, setNewStaff] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    role: 'PLATFORM_STAFF' as PlatformStaffRole,
  });

  const reload = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<StaffResponse>('/platform/staff', {}, accessToken);
      setStaff(data.staff);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load platform staff');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, [accessToken]);

  const handleCreate = async () => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest('/platform/staff', {
        method: 'POST',
        body: JSON.stringify({
          firstName: newStaff.firstName,
          lastName: newStaff.lastName,
          email: newStaff.email,
          password: newStaff.password,
          role: newStaff.role,
        }),
      }, accessToken);
      setNewStaff({
        firstName: '',
        lastName: '',
        email: '',
        password: '',
        role: 'PLATFORM_STAFF',
      });
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to create platform staff');
    }
  };

  const handleRoleChange = async (member: StaffMember, role: PlatformStaffRole) => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest(`/platform/staff/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }, accessToken);
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update platform staff');
    }
  };

  const handleRemove = async (member: StaffMember) => {
    if (!accessToken) return;
    if (!confirm(`Remove platform access for ${member.firstName} ${member.lastName}?`)) return;
    setError(null);
    try {
      await apiRequest(`/platform/staff/${member.id}`, { method: 'DELETE' }, accessToken);
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to remove platform staff');
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading platform staff...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="panel">
        <div className="panel-head">
          <h4>Platform Staff</h4>
          <span className="pill">Super Admin</span>
        </div>

        {error ? <div className="error">{error}</div> : null}

        <div className="form-stack">
          <div className="form-section">
            <div className="form-section-title">Invite staff</div>
            <div className="form-grid">
              <label className="field">
                <span>First name</span>
                <input
                  className="input"
                  value={newStaff.firstName}
                  onChange={(event) => setNewStaff({ ...newStaff, firstName: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Last name</span>
                <input
                  className="input"
                  value={newStaff.lastName}
                  onChange={(event) => setNewStaff({ ...newStaff, lastName: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  className="input"
                  value={newStaff.email}
                  onChange={(event) => setNewStaff({ ...newStaff, email: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Role</span>
                <select
                  className="select"
                  value={newStaff.role}
                  onChange={(event) => setNewStaff({ ...newStaff, role: event.target.value as PlatformStaffRole })}
                >
                  <option value="PLATFORM_STAFF">Platform Staff</option>
                  <option value="SUPER_ADMIN">Super Admin</option>
                </select>
              </label>
              <label className="field">
                <span>Temporary password</span>
                <input
                  className="input"
                  type="password"
                  value={newStaff.password}
                  onChange={(event) => setNewStaff({ ...newStaff, password: event.target.value })}
                />
              </label>
            </div>
          </div>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleCreate}>
              Create staff account
            </button>
          </div>
        </div>

        <div className="table">
          {staff.map((member) => {
            const role = member.roles.includes('SUPER_ADMIN') ? 'SUPER_ADMIN' : 'PLATFORM_STAFF';
            return (
              <div key={member.id} className="table-row">
                <div>
                  <strong>{member.firstName} {member.lastName}</strong>
                  <div className="muted">{member.email}</div>
                </div>
                <div className="muted">{role === 'SUPER_ADMIN' ? 'Super Admin' : 'Platform Staff'}</div>
                <div>
                  <span className={member.status === 'ACTIVE' ? 'status active' : 'status inactive'}>
                    {member.status}
                  </span>
                </div>
                <div className="row-actions">
                  {role === 'SUPER_ADMIN' ? (
                    <button
                      className="ghost-button"
                      type="button"
                      onClick={() => handleRoleChange(member, 'PLATFORM_STAFF')}
                    >
                      Make Staff
                    </button>
                  ) : (
                    <button
                      className="ghost-button"
                      type="button"
                      onClick={() => handleRoleChange(member, 'SUPER_ADMIN')}
                    >
                      Make Super Admin
                    </button>
                  )}
                  <button className="ghost-button danger" type="button" onClick={() => handleRemove(member)}>
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
