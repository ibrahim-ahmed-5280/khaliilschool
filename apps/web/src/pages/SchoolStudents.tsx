import { useEffect, useMemo, useState } from 'react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type Student = {
  id: string;
  admissionNo: string;
  firstName: string;
  lastName: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | 'UNKNOWN';
  status: 'ACTIVE' | 'INACTIVE' | 'GRADUATED';
  branch: { id: string; name: string; code: string; isActive: boolean };
  parents: {
    relationship: string;
    isPrimary: boolean;
    parent: { id: string; firstName: string; lastName: string; phone?: string | null; email?: string | null };
  }[];
  enrollments: {
    id: string;
    status: string;
    classRoom: { id: string; name: string };
    academicYear: { id: string; name: string; isCurrent: boolean };
  }[];
};

type StudentResponse = { students: Student[] };

export function SchoolStudentsPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [students, setStudents] = useState<Student[]>([]);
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
      if (selectedBranchId) params.set('branchId', selectedBranchId);
      if (search.trim()) params.set('search', search.trim());
      const query = params.toString();
      const data = await apiRequest<StudentResponse>(
        `/tenants/me/students${query.length > 0 ? `?${query}` : ''}`,
        {},
        accessToken
      );
      setStudents(data.students);
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.message ?? 'Failed to load students');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [accessToken, selectedBranchId, search]);

  const stats = useMemo(() => {
    const active = students.filter((student) => student.status === 'ACTIVE').length;
    const graduated = students.filter((student) => student.status === 'GRADUATED').length;
    const withParent = students.filter((student) => student.parents.length > 0).length;
    return { total: students.length, active, graduated, withParent };
  }, [students]);

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading students...</h3>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Students</p>
          <h3>{stats.total}</h3>
          <span className="muted">Directory records</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Active</p>
          <h3>{stats.active}</h3>
          <span className="muted">Currently enrolled</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">With parent profile</p>
          <h3>{stats.withParent}</h3>
          <span className="muted">Linked parent records</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Graduated</p>
          <h3>{stats.graduated}</h3>
          <span className="muted">Completed students</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h4>Student directory</h4>
          <span className="pill">School Admin</span>
        </div>
        {error ? <div className="error">{error}</div> : null}

        <div className="form-row">
          <label className="field">
            <span>Search by name or admission number</span>
            <input
              className="input"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="e.g. ADM-001 or Ibrahim"
            />
          </label>
          <div className="form-row-actions">
            <button className="primary-button compact" type="button" onClick={() => setSearch(searchInput)}>
              Search
            </button>
          </div>
        </div>

        <div className="table">
          {students.map((student) => {
            const latestEnrollment = student.enrollments[0];
            return (
              <div key={student.id} className="table-row simple">
                <div>
                  <strong>
                    {student.firstName} {student.lastName}
                  </strong>
                  <div className="muted">
                    {student.admissionNo} - {student.branch.name}
                  </div>
                </div>
                <div className="muted">
                  {latestEnrollment
                    ? `${latestEnrollment.classRoom.name} (${latestEnrollment.academicYear.name})`
                    : 'No active class'}
                </div>
                <div>
                  <span className={student.status === 'ACTIVE' ? 'status active' : 'status'}>
                    {student.status}
                  </span>
                </div>
                <div className="muted">
                  {student.parents.length > 0
                    ? student.parents
                        .map((entry) => `${entry.parent.firstName} ${entry.parent.lastName}`)
                        .join(' | ')
                    : 'No parent linked'}
                </div>
              </div>
            );
          })}
          {students.length === 0 ? <div className="muted">No students found.</div> : null}
        </div>
      </section>
    </div>
  );
}
