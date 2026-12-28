import { Suspense } from "react";
import { RecordFlow } from "@/components/RecordFlow";

export default function RecordPage() {
  return (
    <Suspense fallback={null}>
      <RecordFlow />
    </Suspense>
  );
}
