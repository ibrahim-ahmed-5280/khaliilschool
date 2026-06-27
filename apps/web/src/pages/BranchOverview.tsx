import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, BookOpen, School, Users } from 'lucide-react';
import { apiRequest, type ApiError } from '../api';
import { useAuth } from '../auth';

type AcademicsMeta = {
  classes: { id: string }[];
  subjects: { id: string }[];
  teachers: { id: string }[];
  assignments: { id: string }[];
};

type AdmissionItem = {
  id: string;
  firstName: string;
  lastName: string;
  status: 'APPLIED' | 'REVIEWING' | 'APPROVED' | 'REJECTED';
  appliedAt: string;
};

type AdmissionsResponse = { admissions: AdmissionItem[] };

type InvoiceItem = {
  id: string;
  dueDate: string;
  issueDate: string;
  total: string | number;
  status: 'DRAFT' | 'ISSUED' | 'PARTIAL' | 'PAID' | 'VOID';
  student: { firstName: string; lastName: string; admissionNo: string };
};

type InvoicesResponse = { invoices: InvoiceItem[] };

type PaymentItem = {
  id: string;
  amount: string | number;
  paidAt: string;
  method: string;
  invoice: { student: { firstName: string; lastName: string } };
};

type PaymentsResponse = { payments: PaymentItem[] };

type ExamItem = {
  id: string;
  name: string;
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  startsAt: string | null;
  endsAt: string | null;
};

type ExamsResponse = { exams: ExamItem[] };

type TimetableMeta = { entries: { id: string }[] };

const toNumber = (value: string | number) => (typeof value === 'number' ? value : Number(value || 0));
const formatMoney = (value: number) =>
  value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function BranchOverviewPage({
  selectedBranchId,
  branchName,
}: {
  selectedBranchId: string | null;
  branchName: string;
}) {
  const { state } = useAuth();
  const accessToken = state.status === 'authenticated' ? state.tokens.accessToken : null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [academics, setAcademics] = useState<AcademicsMeta | null>(null);
  const [admissions, setAdmissions] = useState<AdmissionItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [timetableEntries, setTimetableEntries] = useState<number>(0);

  useEffect(() => {
    if (!accessToken) return;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const query = selectedBranchId ? `?branchId=${selectedBranchId}` : '';
        const [academicsRes, admissionsRes, invoicesRes, paymentsRes, examsRes, timetableRes] =
          await Promise.all([
            apiRequest<AcademicsMeta>(`/academics/meta${query}`, {}, accessToken),
            apiRequest<AdmissionsResponse>(`/admissions${query}`, {}, accessToken),
            apiRequest<InvoicesResponse>(`/finance/invoices${query}`, {}, accessToken),
            apiRequest<PaymentsResponse>(`/finance/payments${query}`, {}, accessToken),
            apiRequest<ExamsResponse>(`/exams${query}`, {}, accessToken),
            apiRequest<TimetableMeta>(`/timetable/meta${query}`, {}, accessToken),
          ]);

        setAcademics(academicsRes);
        setAdmissions(admissionsRes.admissions);
        setInvoices(invoicesRes.invoices);
        setPayments(paymentsRes.payments);
        setExams(examsRes.exams);
        setTimetableEntries(timetableRes.entries.length);
      } catch (err) {
        const apiError = err as ApiError;
        setError(apiError.message ?? 'Failed to load branch dashboard');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [accessToken, selectedBranchId]);

  const dashboard = useMemo(() => {
    const pendingAdmissions = admissions.filter(
      (item) => item.status === 'APPLIED' || item.status === 'REVIEWING'
    ).length;
    const totalInvoiced = invoices.reduce((sum, item) => sum + toNumber(item.total), 0);
    const totalCollected = payments.reduce((sum, item) => sum + toNumber(item.amount), 0);
    const outstanding = Math.max(0, totalInvoiced - totalCollected);
    const overdue = invoices.filter(
      (invoice) =>
        (invoice.status === 'ISSUED' || invoice.status === 'PARTIAL') &&
        new Date(invoice.dueDate).getTime() < Date.now()
    ).length;
    const upcomingExams = exams
      .filter((exam) => exam.status !== 'CLOSED' && exam.startsAt && new Date(exam.startsAt).getTime() >= Date.now())
      .sort((a, b) => new Date(a.startsAt ?? '').getTime() - new Date(b.startsAt ?? '').getTime());
    const nextExam = upcomingExams[0] ?? null;

    return {
      pendingAdmissions,
      totalCollected,
      outstanding,
      overdue,
      nextExam,
      classes: academics?.classes.length ?? 0,
      subjects: academics?.subjects.length ?? 0,
      teachers: academics?.teachers.length ?? 0,
      assignments: academics?.assignments.length ?? 0,
      publishedExams: exams.filter((exam) => exam.status === 'PUBLISHED').length,
      timetableEntries,
    };
  }, [academics, admissions, invoices, payments, exams, timetableEntries]);

  if (loading) {
    return (
      <section className="panel">
        <h3>Loading branch dashboard...</h3>
      </section>
    );
  }

  if (error) {
    return (
      <section className="panel">
        <div className="error">{error}</div>
      </section>
    );
  }

  return (
    <div className="grid">
      <section className="hero-card">
        <div>
          <p className="eyebrow">Active branch</p>
          <h2>{branchName}</h2>
          <p className="muted">Live academic, admissions, finance, and exam metrics for this branch.</p>
          <div className="chip-row">
            <span className="chip">
              <School size={14} /> {dashboard.classes} classes
            </span>
            <span className="chip">
              <BookOpen size={14} /> {dashboard.subjects} subjects
            </span>
            <span className="chip">
              <Users size={14} /> {dashboard.teachers} teachers
            </span>
            <span className="chip">
              <BadgeCheck size={14} /> {dashboard.assignments} assignments
            </span>
          </div>
        </div>
        <div className="hero-panel">
          <div>
            <p className="eyebrow">Today</p>
            <h3>{new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}</h3>
          </div>
          <div>
            <p className="eyebrow">Next exam</p>
            <h4>{dashboard.nextExam?.name ?? 'No upcoming exam'}</h4>
            <span className="muted">
              {dashboard.nextExam?.startsAt ? formatDate(dashboard.nextExam.startsAt) : 'Schedule pending'}
            </span>
          </div>
        </div>
      </section>

      <section className="card-grid">
        <div className="stat-card">
          <p className="eyebrow">Admissions pending</p>
          <h3>{dashboard.pendingAdmissions}</h3>
          <span className="muted">Applied + reviewing</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Collected</p>
          <h3>{formatMoney(dashboard.totalCollected)}</h3>
          <span className="muted">Branch payments received</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Outstanding</p>
          <h3>{formatMoney(dashboard.outstanding)}</h3>
          <span className="muted">{dashboard.overdue} overdue invoices</span>
        </div>
        <div className="stat-card">
          <p className="eyebrow">Timetable slots</p>
          <h3>{dashboard.timetableEntries}</h3>
          <span className="muted">Published lesson entries</span>
        </div>
      </section>

      <section className="panel-grid">
        <div className="panel">
          <div className="panel-head">
            <h4>Latest admissions</h4>
            <span className="pill">Branch pipeline</span>
          </div>
          <ul className="list">
            {admissions.slice(0, 4).map((admission) => (
              <li key={admission.id}>
                <span>
                  {admission.firstName} {admission.lastName}
                </span>
                <span className="muted">
                  {admission.status} - {formatDate(admission.appliedAt)}
                </span>
              </li>
            ))}
            {admissions.length === 0 ? <li className="muted">No admissions found.</li> : null}
          </ul>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h4>Recent payments</h4>
            <span className="pill">Collections</span>
          </div>
          <ul className="list">
            {payments.slice(0, 4).map((payment) => (
              <li key={payment.id}>
                <span>
                  {payment.invoice.student.firstName} {payment.invoice.student.lastName}
                </span>
                <span className="muted">
                  {formatMoney(toNumber(payment.amount))} - {payment.method} - {formatDate(payment.paidAt)}
                </span>
              </li>
            ))}
            {payments.length === 0 ? <li className="muted">No payments found.</li> : null}
          </ul>
        </div>
      </section>
    </div>
  );
}
