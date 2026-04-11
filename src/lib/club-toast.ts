export const CLUB_TOAST_EVENT = "tavo:club-toast" as const;

export type ClubToastVariant = "default" | "warning";
export type ClubToastPlacement = "top-end" | "top-center";

export type ClubToastDetail = {
  message: string;
  /** Default 5000 ms */
  durationMs?: number;
  variant?: ClubToastVariant;
  placement?: ClubToastPlacement;
};

export type ShowClubToastOptions = {
  durationMs?: number;
  variant?: ClubToastVariant;
  placement?: ClubToastPlacement;
};

/** Toast tipo “push” nell’area club: montare `ClubToastHost` nel layout locale (`ClubCollapsibleShell`). */
export function showClubToast(message: string, options?: ShowClubToastOptions): void {
  if (typeof window === "undefined") return;
  const detail: ClubToastDetail = {
    message,
    durationMs: options?.durationMs ?? 5000,
    variant: options?.variant ?? "default",
    placement: options?.placement ?? "top-end",
  };
  window.dispatchEvent(new CustomEvent(CLUB_TOAST_EVENT, { detail }));
}
