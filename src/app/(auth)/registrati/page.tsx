import { Suspense } from "react";
import RegistratiClient from "./RegistratiClient";

export default function RegistratiPage() {
  return (
    <Suspense fallback={<div>Caricamento...</div>}>
      <RegistratiClient />
    </Suspense>
  );
}
