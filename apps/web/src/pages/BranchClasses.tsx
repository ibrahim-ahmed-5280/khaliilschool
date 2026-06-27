import { BranchAcademicsPage } from './BranchAcademics';

export function BranchClassesPage({ selectedBranchId }: { selectedBranchId: string | null }) {
  return <BranchAcademicsPage selectedBranchId={selectedBranchId} view="classes" />;
}
