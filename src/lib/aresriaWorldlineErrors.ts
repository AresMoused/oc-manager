import { NextResponse } from "next/server";

/** True when an error came from requireWorldline for a worldline missing from the catalog. */
export function isWorldlineNotFound(e: unknown): boolean {
  return (
    !!e &&
    typeof e === "object" &&
    (e as { message?: unknown }).message === "worldline_not_found"
  );
}

/** 404 response for a missing / deleted worldline, or null if the error is something else. */
export function worldlineNotFoundResponse(e: unknown): NextResponse | null {
  if (!isWorldlineNotFound(e)) return null;
  return NextResponse.json({ error: "worldline_not_found" }, { status: 404 });
}
