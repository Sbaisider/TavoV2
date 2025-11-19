"use client";
<<<<<<< HEAD
import { useEffect } from "react";

=======

import { useEffect } from "react";

>>>>>>> 099c268 (feat: Register Discoteca, sistemato admin, dashboard discoteche e admin)
export default function ConsoleDispatcher() {
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/me", { cache: "no-store" });
<<<<<<< HEAD
        if (!r.ok) { window.location.href = "/console/login"; return; }
        const j = await r.json();
        window.location.href = j?.user?.isPlatformAdmin ? "/console/admin" : "/console/dashboard";
=======
        if (!r.ok) {
          window.location.href = "/console/login";
          return;
        }

        const j = await r.json();
        const isAdmin = j?.user?.isPlatformAdmin === true;

        if (isAdmin) {
          window.location.href = "/console/admin";
        } else {
          window.location.href = "/console/dashboard";
        }
>>>>>>> 099c268 (feat: Register Discoteca, sistemato admin, dashboard discoteche e admin)
      } catch {
        window.location.href = "/console/login";
      }
    })();
  }, []);
<<<<<<< HEAD
  return null;
}
=======

  return null;
}
>>>>>>> 099c268 (feat: Register Discoteca, sistemato admin, dashboard discoteche e admin)
