"use client";

import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import {
  type SerataTavoliViewMode,
  readSerataTavoliViewMode,
  writeSerataTavoliViewMode,
} from "@/lib/serata-tavoli-view-mode";
import { SerataTavoliViewModeSwitch } from "./SerataTavoliViewModeSwitch";
import { EventTavoliSection } from "./EventTavoliSection";
import styles from "../../../club.module.css";

/** Props serializzabili dal Server Component (niente funzioni). `groupReservationsByZone` la imposta il layout in base alla vista. */
export type SerataTavoliPiantinaTableProps = Omit<
  ComponentProps<typeof EventTavoliSection>,
  "groupReservationsByZone"
>;

type Props = {
  eventId: string;
  mapSection: ReactNode;
  tavoliSectionProps: SerataTavoliPiantinaTableProps;
};

const DEFAULT_MODE: SerataTavoliViewMode = "split";

export function SerataTavoliPiantinaLayout({ eventId, mapSection, tavoliSectionProps }: Props) {
  const [mode, setMode] = useState<SerataTavoliViewMode>(DEFAULT_MODE);

  useEffect(() => {
    const stored = readSerataTavoliViewMode(eventId);
    if (stored) setMode(stored);
  }, [eventId]);

  const setModePersist = (next: SerataTavoliViewMode) => {
    setMode(next);
    writeSerataTavoliViewMode(eventId, next);
  };

  return (
    <div className={styles.serataTavoliDashboard} data-view-mode={mode}>
      <header className={styles.serataTavoliDashboardToolbar}>
        <SerataTavoliViewModeSwitch value={mode} onChange={setModePersist} />
      </header>
      <div className={styles.serataTavoliDashboardGrid}>
        <div className={styles.serataTavoliDashboardColMap}>{mapSection}</div>
        <div className={styles.serataTavoliDashboardColTable}>
          <EventTavoliSection
            {...tavoliSectionProps}
            groupReservationsByZone={mode === "table"}
          />
        </div>
      </div>
    </div>
  );
}
