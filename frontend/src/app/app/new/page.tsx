import { Suspense } from "react";
import { NewCaseView } from "@/components/views/NewCaseView";

export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton h-40" />}>
      <NewCaseView />
    </Suspense>
  );
}
