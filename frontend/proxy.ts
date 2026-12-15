import { NextResponse, type NextRequest } from "next/server";

// Keyless vector tiles, sprites and fonts for the trip map. The Geoapify key stays server-side.
const MAP_TILES = "https://tiles.openfreemap.org";
// Photos of places in a plan, found by the API on Wikimedia Commons and shown with their credit.
const PLACE_PHOTOS = "https://upload.wikimedia.org";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const origins = [process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"]
    .filter(Boolean).map((value) => new URL(value!).origin).join(" ");
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'", `img-src 'self' blob: data: ${MAP_TILES} ${PLACE_PHOTOS}`, "font-src 'self'",
    `connect-src 'self' ${origins} ${MAP_TILES}${isDev ? " ws://localhost:* ws://127.0.0.1:*" : ""}`,
    // MapLibre's worker is served from public/maplibre (see scripts/copy-maplibre-worker.cjs).
    "worker-src 'self' blob:",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
