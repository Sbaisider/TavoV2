"use client";

import { ShellAccountMenu } from "./ShellAccountMenu";

/** Menu Account nello shell club (senza «Customer Area»: già nello switcher locale). */
export function ClubAccountMenu() {
  return <ShellAccountMenu menuIdPrefix="club" showPersonalSpace={false} />;
}
