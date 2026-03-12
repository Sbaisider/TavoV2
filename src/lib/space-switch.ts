/**
 * Builds the target href when switching space (spec §4.7).
 * Preserves the current section when it exists in the target space; otherwise fallback to root.
 * Does not leak tenant-specific IDs (e.g. event id) across clubs.
 */
export function getSpaceSwitchHref(
  currentPathname: string,
  target: { type: "personal" } | { type: "club"; slug: string }
): string {
  if (target.type === "personal") return "/app/personal";

  const slug = target.slug;
  const clubPrefix = "/app/club/";

  if (!currentPathname.startsWith(clubPrefix)) {
    return `/app/club/${slug}`;
  }

  const afterClub = currentPathname.slice(clubPrefix.length);
  const parts = afterClub.split("/").filter(Boolean);
  if (parts.length === 0) return `/app/club/${slug}`;

  const [_currentSlug, segment1, _segment2] = parts;

  if (segment1 === "serate") {
    return `/app/club/${slug}/serate`;
  }

  if (segment1 === "layout-request") {
    return `/app/club/${slug}/layout-request`;
  }

  return `/app/club/${slug}`;
}
