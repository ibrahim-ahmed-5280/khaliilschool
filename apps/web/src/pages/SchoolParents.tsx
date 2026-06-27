import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type ParentRecord = {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  email?: string | null;
  students: {
    relationship: string;
    isPrimary: boolean;
    student: {
      id: string;
      admissionNo: string;
      firstName: string;
      lastName: string;
      status: 'ACTIVE' | 'INACTIVE' | 'GRADUATED';
      branch: { id: string; name: string; code: string };
    };
  }[];
};

type ParentResponse = { parents: ParentRecord[] };

export function SchoolParentsPage() {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [parents, setParents] = useState<ParentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');

  const load = async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      const query = params.toString();
      const data = await apiRequest<ParentResponse>(
        `/tenants/me/parents${query.length > 0 ? `?${query}` : ''}`,
        {},
        accessToken
      );
      setParents(data.parents);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load parent directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken, search]);

  const stats = useMemo(() => {
    const withPhone = parents.filter((parent) => !!parent.phone).length;
    const linkedStudents = parents.reduce((sum, parent) => sum + parent.students.length, 0);
    return { total: parents.length, withPhone, linkedStudents };
  }, [parents]);

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading parents...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Parents</p>
          <h3>{stats.total}</h3>
          <span className="muted">Registered records</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">With phone</p>
          <h3>{stats.withPhone}</h3>
          <span className="muted">Ready for communication</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Linked students</p>
          <h3>{stats.linkedStudents}</h3>
          <span className="muted">Parent-child links</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Parent directory</h4>
          <span className="pill">School Admin</span>
        </div>
        {error ? <div className="error">{error}</div> : null}

        <div className="form-row">
          <label className="field">
            <span>Search by parent name, phone, or email</span>
            <input
              className="input"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="e.g. Ayaan or +252"
            />
          </label>
          <div className="form-row-actions">
            <button className="primary-button compact" type="button" onClick={() => setSearch(searchInput)}>
              Search
            </button>
          </div>
        </div>

        <div className="table">
          {parents.map((parent) => (
            <div key={parent.id} className="table-row simple">
              <div>
                <strong>
                  {parent.firstName} {parent.lastName}
                </strong>
                <div className="muted">{parent.phone ?? '-'} - {parent.email ?? '-'}</div>
              </div>
              <div className="muted">{parent.students.length} linked students</div>
              <div className="muted">
                {parent.students
                  .map((entry) => `${entry.student.admissionNo} (${entry.relationship})`)
                  .join(' | ') || 'No linked students'}
              </div>
              <div className="muted">
                {parent.students
                  .map((entry) => entry.student.branch.name)
                  .filter((value, index, all) => all.indexOf(value) === index)
                  .join(' | ') || '-'}
              </div>
            </div>
          ))}
          {parents.length === 0 ? <div className="muted">No parents found.</div> : null}
        </div>
      </section>
    </div>
  );
}
