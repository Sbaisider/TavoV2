// src/app/console/app/ModuleCard.tsx
/*
Client Component per le card dei moduli nella dashboard.
Gestisce l'effetto hover con CSS puro, senza handler JavaScript.
*/
"use client";

import Link from "next/link";

type ModuleCardProps = {
  label: string;
  title: string;
  description: string;
  href?: string;
  disabled?: boolean;
  disabledText?: string;
};

export default function ModuleCard({
  label,
  title,
  description,
  href,
  disabled = false,
  disabledText = "Coming soon",
}: ModuleCardProps) {
  const content = (
    <article className={`card panel glass ${!disabled && href ? "clickable-card" : ""}`}>
      <div className="card-body stack-sm">
        <p className="label">{label}</p>
        <h3 className="h5">{title}</h3>
        <p className="helper">{description}</p>
        {disabled ? (
          <button className="link-btn" disabled style={{ opacity: 0.5, cursor: "not-allowed" }}>
            {disabledText}
          </button>
        ) : (
          <span className="link-btn">Entra nel modulo →</span>
        )}
      </div>
    </article>
  );

  if (disabled || !href) {
    return content;
  }

  return (
    <Link href={href} className="block" style={{ textDecoration: "none", color: "inherit" }}>
      {content}
    </Link>
  );
}
