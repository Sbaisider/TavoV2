// src/app/console/magazzino/page.tsx
/*
Redirect temporaneo da /console/magazzino a /console/app/magazzino
Mantiene compatibilità con link esistenti
*/
import { redirect } from "next/navigation";

export default function MagazzinoRedirect() {
  redirect("/console/app/magazzino");
}
