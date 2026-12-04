import { Suspense } from "react";
import { OverviewView } from "@/components/views/OverviewView";

export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton h-40" />}>
      <OverviewView />
    </Suspense>
  );
}
