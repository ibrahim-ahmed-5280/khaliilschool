import { useEffect, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type Tenant = {
  id: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'SUSPENDED';
};

type TenantResponse = { tenants: Tenant[] };

type SchoolAdminRecord = {
  assignmentId: string;
  tenant: Tenant;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    status: 'ACTIVE' | 'DISABLED' | 'INVITED';
    createdAt: string;
  };
  createdAt: string;
};

type SchoolAdminResponse = { admins: SchoolAdminRecord[] };

export function PlatformSchoolAdminsPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;
  const isSuperAdmin =
    state.status === 'authenticated' && state.context.platformRoles.includes('SUPER_ADMIN');

  const [admins, setAdmins] = useState<SchoolAdminRecord[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newAdmin, setNewAdmin] = useState({
    tenantId: '',
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    phone: '',
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAdmin, setEditAdmin] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    status: 'ACTIVE' as 'ACTIVE' | 'DISABLED' | 'INVITED',
  });

  const reload = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [adminData, tenantData] = await Promise.all([
        apiRequest<SchoolAdminResponse>('/platform/tenant-admins', {}, accessToken),
        apiRequest<TenantResponse>('/platform/tenants', {}, accessToken),
      ]);
      setAdmins(adminData.admins);
      setTenants(tenantData.tenants);
      setNewAdmin((prev) => ({
        ...prev,
        tenantId: prev.tenantId || tenantData.tenants[0]?.id || '',
      }));
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load school admins');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, [accessToken]);

  const handleCreate = async () => {
    if (!accessToken) return;
    if (!isSuperAdmin) return;
    setError(null);
    try {
      await apiRequest(
        '/platform/tenant-admins',
        {
          method: 'POST',
          body: JSON.stringify({
            tenantId: newAdmin.tenantId,
            firstName: newAdmin.firstName,
            lastName: newAdmin.lastName,
            email: newAdmin.email,
            password: newAdmin.password,
            phone: newAdmin.phone || undefined,
          }),
        },
        accessToken
      );

      setNewAdmin({
        tenantId: tenants[0]?.id || '',
        firstName: '',
        lastName: '',
        email: '',
        password: '',
        phone: '',
      });
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to create school admin');
    }
  };

  const startEdit = (item: SchoolAdminRecord) => {
    setEditingId(item.assignmentId);
    setEditAdmin({
      firstName: item.user.firstName,
      lastName: item.user.lastName,
      email: item.user.email,
      phone: item.user.phone ?? '',
      password: '',
      status: item.user.status,
    });
  };

  const handleUpdate = async () => {
    if (!accessToken || !editingId) return;
    if (!isSuperAdmin) return;
    setError(null);
    try {
      await apiRequest(
        `/platform/tenant-admins/${editingId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            firstName: editAdmin.firstName,
            lastName: editAdmin.lastName,
            email: editAdmin.email,
            phone: editAdmin.phone || null,
            status: editAdmin.status,
            password: editAdmin.password || undefined,
          }),
        },
        accessToken
      );
      setEditingId(null);
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update school admin');
    }
  };

  const handleDelete = async (assignmentId: string) => {
    if (!accessToken) return;
    if (!isSuperAdmin) return;
    if (!confirm('Delete this school admin assignment?')) return;
    setError(null);
    try {
      await apiRequest(`/platform/tenant-admins/${assignmentId}`, { method: 'DELETE' }, accessToken);
      if (editingId === assignmentId) {
        setEditingId(null);
      }
      reload();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to delete school admin');
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading school admins...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="panel">
        <div className="panel-head">
          <h4>School Admins</h4>
          <span className="pill">Tenant access</span>
        </div>

        {error ? <div className="error">{error}</div> : null}

        {isSuperAdmin ? (
          <div className="form-stack">
            <div className="form-section">
              <div className="form-section-title">Create school admin</div>
              <div className="form-grid">
                <label className="field">
                  <span>School</span>
                  <select
                    className="select"
                    value={newAdmin.tenantId}
                    onChange={(event) => setNewAdmin({ ...newAdmin, tenantId: event.target.value })}
                  >
                    <option value="">Select school</option>
                    {tenants.map((tenant) => (
                      <option key={tenant.id} value={tenant.id}>
                        {tenant.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>First name</span>
                  <input
                    className="input"
                    value={newAdmin.firstName}
                    onChange={(event) => setNewAdmin({ ...newAdmin, firstName: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Last name</span>
                  <input
                    className="input"
                    value={newAdmin.lastName}
                    onChange={(event) => setNewAdmin({ ...newAdmin, lastName: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Email</span>
                  <input
                    className="input"
                    type="email"
                    value={newAdmin.email}
                    onChange={(event) => setNewAdmin({ ...newAdmin, email: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Password</span>
                  <input
                    className="input"
                    type="password"
                    value={newAdmin.password}
                    onChange={(event) => setNewAdmin({ ...newAdmin, password: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Phone (optional)</span>
                  <input
                    className="input"
                    value={newAdmin.phone}
                    onChange={(event) => setNewAdmin({ ...newAdmin, phone: event.target.value })}
                  />
                </label>
              </div>
            </div>

            <div className="form-actions">
              <button className="primary-button" type="button" onClick={handleCreate}>
                Create school admin
              </button>
            </div>
          </div>
        ) : null}

        {editingId && isSuperAdmin ? (
          <div className="form-stack">
            <div className="form-section">
              <div className="form-section-title">Edit school admin</div>
              <div className="form-grid">
                <label className="field">
                  <span>First name</span>
                  <input
                    className="input"
                    value={editAdmin.firstName}
                    onChange={(event) => setEditAdmin({ ...editAdmin, firstName: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Last name</span>
                  <input
                    className="input"
                    value={editAdmin.lastName}
                    onChange={(event) => setEditAdmin({ ...editAdmin, lastName: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Email</span>
                  <input
                    className="input"
                    type="email"
                    value={editAdmin.email}
                    onChange={(event) => setEditAdmin({ ...editAdmin, email: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Phone</span>
                  <input
                    className="input"
                    value={editAdmin.phone}
                    onChange={(event) => setEditAdmin({ ...editAdmin, phone: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>New password (optional)</span>
                  <input
                    className="input"
                    type="password"
                    value={editAdmin.password}
                    onChange={(event) => setEditAdmin({ ...editAdmin, password: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Status</span>
                  <select
                    className="select"
                    value={editAdmin.status}
                    onChange={(event) =>
                      setEditAdmin({
                        ...editAdmin,
                        status: event.target.value as 'ACTIVE' | 'DISABLED' | 'INVITED',
                      })
                    }
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="DISABLED">Disabled</option>
                    <option value="INVITED">Invited</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="form-actions">
              <button className="primary-button" type="button" onClick={handleUpdate}>
                Save changes
              </button>
              <button className="ghost-button" type="button" onClick={() => setEditingId(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="table">
          {admins.map((item) => (
            <div key={item.assignmentId} className="table-row compact">
              <div>
                <strong>{item.user.firstName} {item.user.lastName}</strong>
                <div className="muted">{item.user.email}</div>
              </div>
              <div className="muted">{item.tenant.name}</div>
              <div>
                <span className={item.user.status === 'ACTIVE' ? 'status active' : 'status inactive'}>
                  {item.user.status}
                </span>
              </div>
              <div className="row-actions">
                {isSuperAdmin ? (
                  <button className="ghost-button" type="button" onClick={() => startEdit(item)}>
                    Edit
                  </button>
                ) : null}
                {isSuperAdmin ? (
                  <button className="ghost-button danger" type="button" onClick={() => handleDelete(item.assignmentId)}>
                    Delete
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
