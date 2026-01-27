"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";

type IconName = "table" | "cocktail" | "box" | "roles" | "search" | "gear";
function Icon({ name }: { name: IconName }) {
  const common: React.SVGProps<SVGSVGElement> = {
    width: 18, height: 18, viewBox: "0 0 24 24",
    fill: "none", stroke: "currentColor", strokeWidth: 2,
    strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true
  };
  switch (name) {
    case "table":   return (<svg {...common}><rect x="3" y="6" width="18" height="4" rx="1"/><path d="M7 10v8M17 10v8M3 14h18"/></svg>);
    case "cocktail":return (<svg {...common}><path d="M3 5h18"/><path d="M19 5l-7 7-7-7"/><path d="M12 12v6"/><path d="M9 21h6"/></svg>);
    case "box":     return (<svg {...common}><path d="M12 2l8 4-8 4-8-4 8-4Z"/><path d="M4 6v8l8 4 8-4V6"/><path d="M12 10v8"/></svg>);
    case "roles":   return (<svg {...common}><circle cx="9" cy="8" r="3"/><path d="M2 20a7 7 0 0 1 14 0"/><rect x="15" y="4" width="7" height="7" rx="1"/><path d="M16.5 7.5h4"/></svg>);
    case "search":  return (<svg {...common}><circle cx="11" cy="11" r="6"/><path d="M20 20l-3.5-3.5"/></svg>);
    case "gear":    return (<svg {...common}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .39 1.75"/></svg>);
  }
}

const sections = [
  { label: "Operatività", items: [
    { label: "Tavoli", href: "/console/tavoli", icon: "table" as const },
    { label: "Bar",    href: "/console/bar",    icon: "cocktail" as const },
  ]},
  { label: "Gestione", items: [
    { label: "Magazzino", href: "/console/app/magazzino", icon: "box" as const },
    { label: "Ruoli",     href: "/console/ruoli",     icon: "roles" as const },
  ]},
  { label: "Amministrazione", items: [
    { label: "Report",       href: "/console/report",       icon: "search" as const },
    { label: "Impostazioni", href: "/console/impostazioni", icon: "gear"   as const },
  ]},
];

export default function NavMenu() {
  const pathname = usePathname();
  if (pathname !== "/console/dashboard") return null;

  const [open, setOpen] = useState<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function openNow(k: string) {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    setOpen(k);
  }
  function delayedClose() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(null), 180);
  }

  return (
    <nav className="dashboard-nav nav-sections" role="menubar">
      {sections.map(sec => (
        <div
          key={sec.label}
          className="nav-item"
          onMouseEnter={() => openNow(sec.label)}
          onMouseLeave={delayedClose}
        >
          <button
            className="nav-link nav-button"
            type="button"
            aria-haspopup="true"
            aria-expanded={open === sec.label}
          >
            {sec.label}
          </button>

          <div className={`nav-dropdown glass ${open === sec.label ? "open" : ""}`} role="menu">
            <ul className="nav-list">
              {sec.items.map(it => (
                <li key={it.href}>
                  <Link href={it.href} className="nav-link-item" role="menuitem">
                    <span className="nav-link-content">
                      <Icon name={it.icon} />
                      <span>{it.label}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <span className="hover-bridge" aria-hidden="true" />
        </div>
      ))}
    </nav>
  );
}
