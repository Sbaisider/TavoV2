"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  type SerataTavoliViewMode,
  readSerataTavoliViewMode,
  writeSerataTavoliViewMode,
} from "@/lib/serata-tavoli-view-mode";
import { SerataTavoliViewModeSwitch } from "./SerataTavoliViewModeSwitch";
import styles from "../../../club.module.css";

type Props = {
  eventId: string;
  mapSection: ReactNode;
  tableSection: ReactNode;
};

const DEFAULT_MODE: SerataTavoliViewMode = "split";

export function SerataTavoliPiantinaLayout({ eventId, mapSection, tableSection }: Props) {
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
        <div className={styles.serataTavoliDashboardColTable}>{tableSection}</div>
      </div>
    </div>
  );
}
