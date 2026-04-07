"use client";

import { useId } from "react";
import type { SerataTavoliViewMode } from "@/lib/serata-tavoli-view-mode";
import switchStyles from "./SerataTavoliViewModeSwitch.module.css";

type Props = {
  value: SerataTavoliViewMode;
  onChange: (mode: SerataTavoliViewMode) => void;
};

function IconList({ className }: { className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M2 3h12v2H2V3zm0 4h12v2H2V7zm0 4h8v2H2v-2z"
        opacity="0.92"
      />
    </svg>
  );
}

/** Planimetria: quattro ambienti in griglia (lettura “floor plan”). */
function IconFloorPlan({ className }: { className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M3 3h5v5H3V3zm8 0h5v5h-5V3zM3 10h5v5H3v-5zm8 0h5v5h-5v-5z"
        opacity="0.92"
      />
    </svg>
  );
}

/** Pannello elenco + piantina affiancati (split / combinata). */
function IconListAndPlan({ className }: { className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M2 5h4v1H2zm0 3h4v1H2zm0 3h3v1H2zM9 4h2v3H9zM12 4h2v3H12zM9 8h2v4H9zM12 8h2v4H12z"
        opacity="0.9"
      />
    </svg>
  );
}

const OPTIONS: {
  id: SerataTavoliViewMode;
  label: string;
  shortLabel: string;
  Icon: typeof IconList;
}[] = [
  { id: "table", label: "Elenco", shortLabel: "Elenco", Icon: IconList },
  { id: "map", label: "Piantina", shortLabel: "Piantina", Icon: IconFloorPlan },
  { id: "split", label: "Entrambi", shortLabel: "Entrambi", Icon: IconListAndPlan },
];

export function SerataTavoliViewModeSwitch({ value, onChange }: Props) {
  const labelId = useId();
  return (
    <div className={switchStyles.wrap}>
      <span className={switchStyles.label} id={labelId}>
        Vista
      </span>
      <div className={switchStyles.group} role="radiogroup" aria-labelledby={labelId}>
        {OPTIONS.map(({ id, label, shortLabel, Icon }) => {
          const active = value === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              title={label}
              className={`${switchStyles.segment} ${active ? switchStyles.segmentActive : ""}`}
              onClick={() => onChange(id)}
            >
              <Icon className={switchStyles.icon} />
              <span className={switchStyles.labelLong}>{label}</span>
              <span className={switchStyles.labelShort}>{shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
