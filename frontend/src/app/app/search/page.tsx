import { Suspense } from "react";
import { SearchView } from "@/components/views/SearchView";

export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton h-40" />}>
      <SearchView />
    </Suspense>
  );
}
