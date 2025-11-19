// src/app/api/cambusa/budget/route.ts
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ ok: true, route: "magazzino/scarico-bar" });
}

// Se ti serve anche il POST, lascia già lo scheletro:
// export async function POST(req: Request) {
//   const body = await req.json();
//   return NextResponse.json({ ok: true, received: body }, { status: 201 });
// }
