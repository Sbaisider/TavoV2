import "server-only";
import { db } from "@/db";
import { publicClubProfiles, events, prLists } from "@/db/schema";
import { and, eq, or } from "drizzle-orm";

export type PublicClub = {
  id: string;
  slug: string;
  displayName: string;
  logoAssetId: string | null;
  isPublished: boolean;
  createdAt: string;
};

export type PublicEvent = {
  id: string;
  name: string;
  dateStart: string;
  dateEnd: string;
  status: string;
  visibility: string;
  currency: string;
  createdAt: string;
};

export type PublicPrList = {
  id: string;
  name: string;
  visibility: string;
  eventId: string;
  createdAt: string;
};

export type ClubWithPrLists = {
  club: PublicClub;
  prLists: PublicPrList[];
};

export async function listPublishedClubs(): Promise<PublicClub[]> {
  const rows = await db
    .select({
      id: publicClubProfiles.id,
      slug: publicClubProfiles.slug,
      displayName: publicClubProfiles.displayName,
      logoAssetId: publicClubProfiles.logoAssetId,
      isPublished: publicClubProfiles.isPublished,
      createdAt: publicClubProfiles.createdAt,
    })
    .from(publicClubProfiles)
    .where(eq(publicClubProfiles.isPublished, true));
  return rows as PublicClub[];
}

export async function listClubs(options?: { limit?: number; q?: string }): Promise<PublicClub[]> {
  let query = db
    .select({
      id: publicClubProfiles.id,
      slug: publicClubProfiles.slug,
      displayName: publicClubProfiles.displayName,
      logoAssetId: publicClubProfiles.logoAssetId,
      isPublished: publicClubProfiles.isPublished,
      createdAt: publicClubProfiles.createdAt,
    })
    .from(publicClubProfiles)
    .where(eq(publicClubProfiles.isPublished, true))
    .orderBy(publicClubProfiles.displayName);

  const rows = await query;
  let result = rows as PublicClub[];

  if (options?.q?.trim()) {
    const q = options.q.trim().toLowerCase();
    result = result.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q)
    );
  }
  if (options?.limit && options.limit > 0) {
    result = result.slice(0, options.limit);
  }
  return result;
}

export async function getClubBySlug(slug: string): Promise<ClubWithPrLists | null> {
  const profile = await db.query.publicClubProfiles.findFirst({
    where: and(
      eq(publicClubProfiles.slug, slug),
      eq(publicClubProfiles.isPublished, true)
    ),
  });
  if (!profile) return null;

  const club: PublicClub = {
    id: profile.id,
    slug: profile.slug,
    displayName: profile.displayName,
    logoAssetId: profile.logoAssetId,
    isPublished: Boolean(profile.isPublished),
    createdAt: profile.createdAt,
  };

  const prRows = await db
    .select({
      id: prLists.id,
      name: prLists.name,
      visibility: prLists.visibility,
      eventId: prLists.eventId,
      createdAt: prLists.createdAt,
    })
    .from(prLists)
    .where(
      and(
        eq(prLists.tenantId, profile.tenantId),
        or(
          eq(prLists.visibility, "PUBLIC"),
          eq(prLists.visibility, "LINK_ONLY")
        )
      )
    )
    .orderBy(prLists.createdAt);

  const prListsData: PublicPrList[] = prRows.map((r) => ({
    id: r.id,
    name: r.name,
    visibility: r.visibility,
    eventId: r.eventId,
    createdAt: r.createdAt,
  }));

  return { club, prLists: prListsData };
}

export async function listPublicEventsForClub(slug: string): Promise<PublicEvent[] | null> {
  const profile = await db.query.publicClubProfiles.findFirst({
    where: and(
      eq(publicClubProfiles.slug, slug),
      eq(publicClubProfiles.isPublished, true)
    ),
    columns: { tenantId: true },
  });
  if (!profile) return null;
  const rows = await db
    .select({
      id: events.id,
      name: events.name,
      dateStart: events.dateStart,
      dateEnd: events.dateEnd,
      status: events.status,
      visibility: events.visibility,
      currency: events.currency,
      createdAt: events.createdAt,
    })
    .from(events)
    .where(
      and(
        eq(events.tenantId, profile.tenantId),
        eq(events.visibility, "PUBLIC")
      )
    )
    .orderBy(events.dateStart);
  return rows as PublicEvent[];
}
