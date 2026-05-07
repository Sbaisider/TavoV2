"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppSpaceSwitcher } from "./AppSpaceSwitcher";
import headerStyles from "./appHeader.module.css";
import { ShellAccountMenu } from "./ShellAccountMenu";

export function AppHeader() {
  const pathname = usePathname();

  if (pathname?.startsWith("/app/admin")) return null;
  if (pathname?.startsWith("/app/club")) return null;

  return (
    <header className={headerStyles.appHeader}>
      <div className={headerStyles.appHeaderLeft}>
        <Link href="/app" className={headerStyles.appHeaderBrand} aria-label="Tavò home">
          <img
            src="/brand/tavo-logo.png"
            alt=""
            aria-hidden
            className={headerStyles.appHeaderBrandLogo}
          />
          <span className={headerStyles.appHeaderBrandText}>Tavò</span>
        </Link>
        <span className={headerStyles.appHeaderSep} aria-hidden />
        <AppSpaceSwitcher />
      </div>
      <ShellAccountMenu menuIdPrefix="app" />
    </header>
  );
}
