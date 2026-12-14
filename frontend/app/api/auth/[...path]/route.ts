import { getAuth } from "@/lib/auth/server";

type Context = { params: Promise<{ path: string[] }> };
function hasTrustedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;

  try {
    const configuredOrigin = process.env.APP_ORIGIN ?? new URL(request.url).origin;
    const appUrl = new URL(configuredOrigin);
    const requestOrigin = new URL(origin);
    const validAppUrl = (appUrl.protocol === "https:" || appUrl.protocol === "http:")
      && !appUrl.username && !appUrl.password && appUrl.pathname === "/"
      && !appUrl.search && !appUrl.hash
      && (process.env.APP_ENV !== "production" || appUrl.protocol === "https:");

    return validAppUrl && requestOrigin.origin === origin && requestOrigin.origin === appUrl.origin;
  } catch {
    return false;
  }
}

async function handle(request: Request, context: Context) {
  if (request.method !== "GET" && !hasTrustedOrigin(request)) {
    return Response.json({ message: "Invalid request origin" }, { status: 403 });
  }
  if (request.method !== "GET" && request.body) {
    if (Number(request.headers.get("content-length") ?? 0) > 16384) {
      return Response.json({ message: "Request body is too large" }, { status: 413 });
    }
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), 10000); });
    try {
      while (true) {
        const result = await Promise.race([reader.read(), deadline]);
        if (result.done) break;
        size += result.value.byteLength;
        if (size > 16384) return Response.json({ message: "Request body is too large" }, { status: 413 });
        chunks.push(result.value);
      }
      const body = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
      request = new Request(request.url, { method: request.method, headers: request.headers,
        body: new TextDecoder("utf-8", { fatal: true }).decode(body), signal: request.signal });
    } catch {
      return Response.json({ message: "Invalid or timed-out request body" }, { status: 400 });
    } finally { clearTimeout(timer); await reader.cancel().catch(() => {}); }
  }
  try {
    const handler = getAuth().handler();
    const method = request.method as "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
    return await handler[method](request, context);
  } catch {
    return Response.json({ message: "Authentication is temporarily unavailable" }, { status: 503 });
  }
}
export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
export const PATCH = handle;
