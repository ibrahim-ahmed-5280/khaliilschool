import { BranchAcademicsPage } from './BranchAcademics';

export function BranchAssignmentsPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  return <BranchAcademicsPage selectedBranchId={selectedBranchId} view="assignments" />;
}
