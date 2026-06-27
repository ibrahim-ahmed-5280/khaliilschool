import { useEffect, useState } from 'react';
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

export function SchoolBranchesPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newBranch, setNewBranch] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    email: '',
  });

  const [editing, setEditing] = useState<Branch | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    email: '',
    isActive: true,
  });

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<BranchResponse>('/branches', {}, accessToken);
      setBranches(data.branches);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load branches');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken]);

  const handleCreate = async () => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest(
        '/branches',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newBranch.name,
            code: newBranch.code,
            address: newBranch.address || undefined,
            phone: newBranch.phone || undefined,
            email: newBranch.email || undefined,
          }),
        },
        accessToken
      );
      setNewBranch({ name: '', code: '', address: '', phone: '', email: '' });
      load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to create branch');
    }
  };

  const startEdit = (branch: Branch) => {
    setEditing(branch);
    setEditForm({
      name: branch.name,
      code: branch.code,
      address: branch.address ?? '',
      phone: branch.phone ?? '',
      email: branch.email ?? '',
      isActive: branch.isActive,
    });
  };

  const handleUpdate = async () => {
    if (!accessToken || !editing) return;
    setError(null);
    try {
      await apiRequest(
        `/branches/${editing.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editForm.name,
            code: editForm.code,
            address: editForm.address || undefined,
            phone: editForm.phone || undefined,
            email: editForm.email || undefined,
            isActive: editForm.isActive,
          }),
        },
        accessToken
      );
      setEditing(null);
      load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update branch');
    }
  };

  const handleToggleStatus = async (branch: Branch) => {
    if (!accessToken) return;
    setError(null);
    try {
      await apiRequest(
        `/branches/${branch.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isActive: !branch.isActive }),
        },
        accessToken
      );
      load();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to update branch status');
    }
  };

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading branches...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="panel">
        <div className="panel-head">
          <h4>Branches</h4>
          <span className="pill">School Admin</span>
        </div>

        {error ? <div className="error">{error}</div> : null}

        <div className="form-stack">
          <div className="form-section">
            <div className="form-section-title">Add branch</div>
            <div className="form-grid">
              <label className="field">
                <span>Branch name</span>
                <input
                  className="input"
                  value={newBranch.name}
                  onChange={(event) => setNewBranch({ ...newBranch, name: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Branch code</span>
                <input
                  className="input"
                  value={newBranch.code}
                  onChange={(event) => setNewBranch({ ...newBranch, code: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Address</span>
                <input
                  className="input"
                  value={newBranch.address}
                  onChange={(event) => setNewBranch({ ...newBranch, address: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Phone</span>
                <input
                  className="input"
                  value={newBranch.phone}
                  onChange={(event) => setNewBranch({ ...newBranch, phone: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  className="input"
                  value={newBranch.email}
                  onChange={(event) => setNewBranch({ ...newBranch, email: event.target.value })}
                />
              </label>
            </div>
          </div>
          <div className="form-actions">
            <button className="primary-button" type="button" onClick={handleCreate}>
              Create branch
            </button>
          </div>
        </div>

        {editing ? (
          <div className="form-stack">
            <div className="form-section">
              <div className="form-section-title">Edit branch</div>
              <div className="form-grid">
                <label className="field">
                  <span>Branch name</span>
                  <input
                    className="input"
                    value={editForm.name}
                    onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Branch code</span>
                  <input
                    className="input"
                    value={editForm.code}
                    onChange={(event) => setEditForm({ ...editForm, code: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Address</span>
                  <input
                    className="input"
                    value={editForm.address}
                    onChange={(event) => setEditForm({ ...editForm, address: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Phone</span>
                  <input
                    className="input"
                    value={editForm.phone}
                    onChange={(event) => setEditForm({ ...editForm, phone: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Email</span>
                  <input
                    className="input"
                    value={editForm.email}
                    onChange={(event) => setEditForm({ ...editForm, email: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Status</span>
                  <select
                    className="select"
                    value={editForm.isActive ? 'ACTIVE' : 'INACTIVE'}
                    onChange={(event) =>
                      setEditForm({ ...editForm, isActive: event.target.value === 'ACTIVE' })
                    }
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="form-actions">
              <button className="primary-button" type="button" onClick={handleUpdate}>
                Save changes
              </button>
              <button className="ghost-button" type="button" onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="table">
          {branches.map((branch) => (
            <div key={branch.id} className="table-row compact">
              <div>
                <strong>{branch.name}</strong>
                <div className="muted">{branch.code}</div>
              </div>
              <div className="muted">{branch.address ?? '-'}</div>
              <div>
                <span className={branch.isActive ? 'status active' : 'status inactive'}>
                  {branch.isActive ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>
              <div className="row-actions">
                <button className="ghost-button" type="button" onClick={() => startEdit(branch)}>
                  Edit
                </button>
                <button className="ghost-button danger" type="button" onClick={() => handleToggleStatus(branch)}>
                  {branch.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
