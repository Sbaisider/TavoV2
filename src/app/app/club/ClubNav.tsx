"use client";



import Link from "next/link";

import { usePathname, useParams } from "next/navigation";

import { useEffect, useState } from "react";

import styles from "./club.module.css";



function NavChevron({ expanded }: { expanded: boolean }) {

  return (

    <svg

      width="14"

      height="14"

      viewBox="0 0 24 24"

      fill="none"

      stroke="currentColor"

      strokeWidth="2"

      aria-hidden

      style={{

        flexShrink: 0,

        transform: expanded ? "rotate(180deg)" : "rotate(0deg)",

        transition: "transform 0.2s ease",

        opacity: 0.65,

      }}

    >

      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />

    </svg>

  );

}



export function ClubNav() {

  const pathname = usePathname();

  const params = useParams();

  const clubSlug = params?.clubSlug as string | undefined;



  const dashboardHref = clubSlug ? `/app/club/${clubSlug}` : "/app/club";

  const layoutRequestHref = clubSlug ? `/app/club/${clubSlug}/layout-request` : "/app/club/layout-request";

  const serateHref = clubSlug ? `/app/club/${clubSlug}/serate` : "/app/club";

  const sediHref = clubSlug ? `/app/club/${clubSlug}/sedi` : "/app/club";

  const piantineHref = clubSlug ? `/app/club/${clubSlug}/piantine` : "/app/club";

  const tavoliHref = clubSlug ? `/app/club/${clubSlug}/tavoli` : "/app/club";

  const cambusaOrdiniHref = clubSlug ? `/app/club/${clubSlug}/cambusa/ordini-serata` : "/app/club";

  const cambusaStoricoHref = clubSlug ? `/app/club/${clubSlug}/cambusa/storico-ordini` : "/app/club";



  const cambusaPrefix = clubSlug ? `/app/club/${clubSlug}/cambusa` : "";

  const cambusaActive = Boolean(cambusaPrefix && pathname.startsWith(cambusaPrefix));

  const [cambusaExpanded, setCambusaExpanded] = useState(cambusaActive);



  useEffect(() => {

    if (cambusaActive) setCambusaExpanded(true);

  }, [cambusaActive]);



  const navItems = [

    { href: dashboardHref, label: "Dashboard" },

    { href: serateHref, label: "Serate" },

    { href: tavoliHref, label: "Tavoli" },

    { href: sediHref, label: "Sedi" },

    { href: piantineHref, label: "Piantine" },

    { href: layoutRequestHref, label: "Richiesta piantina" },

  ] as const;



  const cambusaSub = [

    { href: cambusaOrdiniHref, label: "Ordini serata" },

    { href: cambusaStoricoHref, label: "Storico ordini" },

  ] as const;



  return (

    <nav className={styles.sidebar} aria-label="Area locale">

      <ul className={styles.navList}>

        {navItems.slice(0, 2).map(({ href, label }) => {

          const isActive =

            href === dashboardHref ? pathname === href : pathname.startsWith(href);

          return (

            <li key={href} className={styles.navItem}>

              <Link

                href={href}

                className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}

              >

                {label}

              </Link>

            </li>

          );

        })}

        {clubSlug ? (

          <li className={styles.navItem}>

            <button

              type="button"

              className={`${styles.navSectionTrigger} ${cambusaActive ? styles.navLinkActive : ""}`}

              aria-expanded={cambusaExpanded}

              aria-controls="club-nav-cambusa-sub"

              id="club-nav-cambusa-heading"

              onClick={() => setCambusaExpanded((v) => !v)}

            >

              <span>Cambusa</span>

              <NavChevron expanded={cambusaExpanded} />

            </button>

            {cambusaExpanded ? (

              <ul

                id="club-nav-cambusa-sub"

                className={styles.navSubList}

                aria-labelledby="club-nav-cambusa-heading"

              >

                {cambusaSub.map(({ href, label }) => {

                  const isActive =

                    href === cambusaOrdiniHref

                      ? pathname === href || pathname.startsWith(`${cambusaOrdiniHref}/`)

                      : pathname.startsWith(href);

                  return (

                    <li key={href}>

                      <Link

                        href={href}

                        className={`${styles.navSubLink} ${isActive ? styles.navSubLinkActive : ""}`}

                        aria-current={isActive ? "page" : undefined}

                      >

                        {label}

                      </Link>

                    </li>

                  );

                })}

              </ul>

            ) : null}

          </li>

        ) : null}

        {navItems.slice(2).map(({ href, label }) => {

          const isActive =

            href === dashboardHref ? pathname === href : pathname.startsWith(href);

          return (

            <li key={href} className={styles.navItem}>

              <Link

                href={href}

                className={`${styles.navLink} ${isActive ? styles.navLinkActive : ""}`}

              >

                {label}

              </Link>

            </li>

          );

        })}

      </ul>

    </nav>

  );

}

