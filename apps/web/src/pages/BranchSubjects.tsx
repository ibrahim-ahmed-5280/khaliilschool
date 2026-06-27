import { BranchAcademicsPage } from './BranchAcademics';

export function BranchSubjectsPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  return <BranchAcademicsPage selectedBranchId={selectedBranchId} view="subjects" />;
}
