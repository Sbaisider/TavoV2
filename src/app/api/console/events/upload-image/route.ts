// src/app/api/console/events/upload-image/route.ts
/*
POST /api/console/events/upload-image - Upload immagine copertina/locandina evento
Salva il file in public/uploads/events/<tenantId>/ e ritorna l'URL pubblico
*/
import { readSession } from "@/lib/auth";
import { writeFile, mkdir } from "fs/promises";
import { randomUUID } from "crypto";
import path from "path";
import { respond, fail } from "@/app/api/utils/errors";

export const runtime = "nodejs"; // assicura accesso al fs

const ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024; // 5MB

export async function POST(req: Request) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    const form = await req.formData();
    const file = form.get("file") as File | null;
    const aspectRatio = String(form.get("aspectRatio") || "1:1"); // 1:1, 4:5, 9:16

    if (!file) {
      return fail("VALIDATION_ERROR", "File mancante", 400);
    }

    // Validazione tipo
    if (!ALLOWED_TYPES.includes(file.type)) {
      return fail("VALIDATION_ERROR", "Tipo file non supportato. Usa JPEG, PNG o WebP", 400);
    }

    // Validazione dimensione
    if (file.size > MAX_SIZE) {
      return fail("VALIDATION_ERROR", "File troppo grande. Massimo 5MB", 400);
    }

    // Salva su disco (public/uploads/events/<tenantId>/filename-uuid.ext)
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const ext = path.extname(file.name) || ".jpg";
    const base = path.basename(file.name, ext);
    const safeBase = base.replace(/[^a-z0-9-_]/gi, "_").toLowerCase();
    const finalName = `event-${safeBase}-${randomUUID()}${ext}`;
    const destDir = path.join(process.cwd(), "public", "uploads", "events", session.tid);
    await mkdir(destDir, { recursive: true });
    const destPath = path.join(destDir, finalName);
    await writeFile(destPath, buffer);

    const publicUrl = `/uploads/events/${session.tid}/${finalName}`;

    return respond({
      url: publicUrl,
      aspectRatio,
    });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/EVENTS/UPLOAD-IMAGE] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'upload dell'immagine", 500);
  }
}
