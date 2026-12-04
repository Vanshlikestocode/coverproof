import { Suspense } from "react";
import { SettingsView } from "@/components/views/SettingsView";

export default function Page() {
  return (
    <Suspense fallback={<div className="skeleton h-40" />}>
      <SettingsView />
    </Suspense>
  );
}
