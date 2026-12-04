import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { processGradingQueue } from "@/lib/grading/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: NextRequest, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

async function handle(request: NextRequest) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) {
    return NextResponse.json(
      { error: "Grading cron is not configured." },
      { status: 503 },
    );
  }
  if (!authorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  // One job per invocation keeps each function well under the 60s limit.
  const worker = request.nextUrl.searchParams.get("worker") ?? "cron";

  try {
    const result = await processGradingQueue({ limit: 1, worker });

    // Drain the rest of the queue in fresh short invocations instead of one
    // long request. Stop if no job was claimed, so a stuck lock cannot loop.
    const processed = result.graded + result.failed + result.retried;
    if (processed > 0 && result.remaining > 0) {
      const next = new URL("/api/cron/grading", request.url);
      next.searchParams.set("limit", "1");
      next.searchParams.set("worker", "chain");

      after(async () => {
        try {
          const response = await fetch(next, {
            headers: { authorization: `Bearer ${secret}` },
            cache: "no-store",
          });
          if (!response.ok) {
            console.error("[grading] chain trigger failed:", response.status);
          }
        } catch (error) {
          console.error(
            "[grading] chain trigger error:",
            error instanceof Error ? error.message : error,
          );
        }
      });
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error(
      "[grading cron] failed:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { error: "Grading run failed." },
      { status: 500 },
    );
  }
}

export const GET = handle;
export const POST = handle;
