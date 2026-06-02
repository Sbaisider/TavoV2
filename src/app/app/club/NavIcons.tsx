"use client";

/**
 * Sidebar nav icons. Stroke-based, 14×14 default to match Linear-style density.
 * All use currentColor so they inherit nav state coloring (muted / text / accent).
 */

type IconProps = { size?: number };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  style: { flexShrink: 0 },
});

export function IconDashboard({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="3" y="3" width="8" height="9" rx="1.5" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" />
      <rect x="13" y="10" width="8" height="11" rx="1.5" />
      <rect x="3" y="14" width="8" height="7" rx="1.5" />
    </svg>
  );
}

export function IconCalendar({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 2v4M16 2v4" />
    </svg>
  );
}

export function IconTables({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M3 10h18" />
      <path d="M5 10v8M19 10v8" />
      <path d="M3 6h18l-1 4H4z" />
    </svg>
  );
}

export function IconLocations({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M12 21s-7-7-7-12a7 7 0 1114 0c0 5-7 12-7 12z" />
      <circle cx="12" cy="9" r="2.5" />
    </svg>
  );
}

export function IconFloorplan({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="3" y="3" width="18" height="18" rx="1.5" />
      <path d="M3 12h7M10 3v9M10 12v9M21 16h-7" />
    </svg>
  );
}

export function IconLayoutRequest({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2v-7" />
      <path d="M18 2l4 4-9 9h-4v-4l9-9z" />
    </svg>
  );
}

export function IconCambusa({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M5 8h14l-1 11a2 2 0 01-2 2H8a2 2 0 01-2-2L5 8z" />
      <path d="M9 8V5a3 3 0 016 0v3" />
    </svg>
  );
}

export function IconWarehouse({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M3 7l9-4 9 4v13H3z" />
      <path d="M8 20v-7h8v7" />
      <path d="M8 13h8" />
    </svg>
  );
}

export function IconAnalytics({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M3 20V11" />
      <path d="M9 20V4" />
      <path d="M15 20v-6" />
      <path d="M21 20V8" />
    </svg>
  );
}

export function IconSettings({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 01-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
    </svg>
  );
}

export function IconReceipt({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M5 3h14v18l-3-2-3 2-3-2-2 2-3-2z" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </svg>
  );
}

export function IconPR({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <circle cx="9" cy="9" r="3" />
      <path d="M3 20a6 6 0 0112 0" />
      <path d="M16 6h5M16 10h5M16 14h3" />
    </svg>
  );
}

export function IconRoles({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

export function IconMenu({ size = 14 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z" />
      <path d="M9 9h7M9 13h7M9 17h4" />
    </svg>
  );
}
