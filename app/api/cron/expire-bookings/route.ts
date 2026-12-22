import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { expireOverdueBookingsBatch } from "@/lib/bookings/expiration";

function isAuthorizedCron(request: Request): boolean {
  const configuredSecret = process.env.CRON_SECRET;
  if (!configuredSecret) {
    return process.env.NODE_ENV !== "production";
  }
  const authHeader = request.headers.get("authorization") || "";
  const expected = `Bearer ${configuredSecret}`;
  const bufA = Buffer.from(authHeader, "utf8");
  const bufB = Buffer.from(expected, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

async function handleExpireCron(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json(
        { error: "Unauthorized cron invocation" },
        { status: 401 }
      );
    }

    const now = new Date();
    const expiredList = await expireOverdueBookingsBatch();

    return NextResponse.json(
      {
        success: true,
        expiredCount: expiredList.length,
        expiredBookings: expiredList,
        timestamp: now.toISOString(),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to expire bookings" },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}

export async function GET(request: Request) {
  return handleExpireCron(request);
}

export async function POST(request: Request) {
  return handleExpireCron(request);
}
