import { Suspense } from "react";
import AccediClient from "./AccediClient";

export default function AccediPage() {
  return (
    <Suspense fallback={<div>Caricamento...</div>}>
      <AccediClient />
    </Suspense>
  );
}
