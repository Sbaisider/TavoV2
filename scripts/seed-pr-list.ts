/**
 * Dev seed: create one PR list for the first published club.
 * Usage: pnpm tsx scripts/seed-pr-list.ts
 */
import { randomUUID } from "crypto";
import { db } from "@/db";
import { publicClubProfiles, locations, events, prLists } from "@/db/schema";
import { eq } from "drizzle-orm";

async function main() {
  const profile = await db.query.publicClubProfiles.findFirst({
    where: eq(publicClubProfiles.isPublished, true),
    columns: { tenantId: true, slug: true, displayName: true },
  });
  if (!profile) {
    console.error("No published club found. Approve an affiliation request first.");
    process.exit(1);
  }

  const location = await db.query.locations.findFirst({
    where: eq(locations.tenantId, profile.tenantId),
    columns: { id: true },
  });
  if (!location) {
    console.error("No location for tenant. Run a full seed first.");
    process.exit(1);
  }

  let event = await db.query.events.findFirst({
    where: eq(events.tenantId, profile.tenantId),
    columns: { id: true },
  });
  if (!event) {
    const eventId = randomUUID();
    const now = new Date();
    const dateStart = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const dateEnd = new Date(dateStart.getTime() + 6 * 60 * 60 * 1000);
    await db.insert(events).values({
      id: eventId,
      tenantId: profile.tenantId,
      locationId: location.id,
      name: "Serata Test",
      dateStart: dateStart.toISOString(),
      dateEnd: dateEnd.toISOString(),
      status: "draft",
      visibility: "PUBLIC",
      currency: "EUR",
      createdAt: now.toISOString(),
    });
    event = { id: eventId };
  }

  const existingPr = await db.query.prLists.findFirst({
    where: eq(prLists.tenantId, profile.tenantId),
    columns: { id: true, name: true },
  });
  if (existingPr) {
    console.log(`PR list already exists: ${existingPr.name} (${existingPr.id})`);
    console.log(`Visit /discoteche/${profile.slug} to test join flow`);
    process.exit(0);
  }

  const prListId = randomUUID();
  const now = new Date().toISOString();
  await db.insert(prLists).values({
    id: prListId,
    tenantId: profile.tenantId,
    locationId: location.id,
    eventId: event.id,
    name: "Lista PR principale",
    visibility: "PUBLIC",
    createdAt: now,
  });

  console.log(`Created PR list "Lista PR principale" for ${profile.displayName}`);
  console.log(`Visit /discoteche/${profile.slug} to test join flow`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
