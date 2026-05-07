import { Suspense } from "react";
import ResetClient from "./ResetClient";

export default function PasswordResetPage() {
  return (
    <Suspense fallback={<div>Caricamento...</div>}>
      <ResetClient />
    </Suspense>
  );
}
