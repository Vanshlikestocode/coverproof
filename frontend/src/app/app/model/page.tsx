import { Suspense } from "react";
import { ModelView } from "@/components/views/ModelView";

export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton h-40" />}>
      <ModelView />
    </Suspense>
  );
}
