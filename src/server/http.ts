import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { currentUser, type User } from "./auth";
import { PlannerError } from "./planner/types";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const notFound = (what: string) => new HttpError(404, `${what} not found.`);

type Ctx<S> = { req: NextRequest; user: User; body: S; params: Record<string, string>; query: URLSearchParams };
type Handler<S> = (ctx: Ctx<S>) => Promise<unknown>;
type RouteCtx = { params: Promise<Record<string, string>> };

/** Rejects cross-site writes. SameSite=Lax already covers this in current browsers. */
function checkOrigin(req: NextRequest) {
  if (req.method === "GET") return;
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) throw new HttpError(403, "Cross-site request blocked.");
}

function failure(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof PlannerError) return NextResponse.json({ error: e.message }, { status: 422 });
  if (e instanceof z.ZodError) {
    const first = e.issues[0];
    return NextResponse.json({ error: first.message, field: first.path.join(".") }, { status: 400 });
  }
  console.error(e);
  return NextResponse.json({ error: "Something went wrong on the server. Try again." }, { status: 500 });
}

async function readBody<S>(req: NextRequest, schema?: z.ZodType<S>): Promise<S> {
  if (!schema) return undefined as S;
  let json: unknown;
  try { json = await req.json(); } catch { throw new HttpError(400, "The request was not valid JSON."); }
  return schema.parse(json);
}

export function api<S = undefined>(schema: z.ZodType<S> | null, handler: Handler<S>) {
  return async (req: NextRequest, ctx: RouteCtx) => {
    try {
      checkOrigin(req);
      const user = await currentUser();
      if (!user) throw new HttpError(401, "Sign in to continue.");
      // A change saved offline by one person must not land in another's account.
      const author = req.headers.get("x-dayforge-user");
      if (author && author !== user.id) throw new HttpError(409, "It was made in another account.");
      const params = (await ctx.params) ?? {}; // Undefined on routes with no dynamic segment.
      for (const [k, v] of Object.entries(params)) if (/^id$|Id$/.test(k) && !z.uuid().safeParse(v).success) throw notFound("Item");
      const result = await handler({ req, user, params, query: req.nextUrl.searchParams, body: await readBody(req, schema ?? undefined) as S });
      return NextResponse.json(result ?? { ok: true });
    } catch (e) { return failure(e); }
  };
}

/** For routes used before signing in. */
export function publicApi<S = undefined>(schema: z.ZodType<S> | null, handler: (ctx: { req: NextRequest; body: S }) => Promise<unknown>) {
  return async (req: NextRequest) => {
    try {
      checkOrigin(req);
      return NextResponse.json((await handler({ req, body: await readBody(req, schema ?? undefined) as S })) ?? { ok: true });
    } catch (e) { return failure(e); }
  };
}
export const clientIp = (req: NextRequest) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
