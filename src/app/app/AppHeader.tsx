"use client";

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
        <AppSpaceSwitcher />
      </div>
      <ShellAccountMenu menuIdPrefix="app" />
    </header>
  );
}
