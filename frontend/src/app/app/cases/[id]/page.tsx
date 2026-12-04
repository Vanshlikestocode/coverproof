import { Suspense } from "react";
import { CaseView } from "@/components/views/CaseView";

export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton h-40" />}>
      <CaseView />
    </Suspense>
  );
}
