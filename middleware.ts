import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtectedPage =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/account") ||
    pathname.startsWith("/admin");

  const isProtectedApi =
    pathname.startsWith("/api/admin") ||
    pathname.startsWith("/api/financials") ||
    pathname.startsWith("/api/manifest") ||
    pathname.startsWith("/api/bookings/manual");

  // Hanya panggil updateSession pada rute privat yang memerlukan autentikasi
  const isProtectedRoute = isProtectedPage || isProtectedApi;

  if (isProtectedRoute) {
    try {
      return await updateSession(request);
    } catch {
      if (isProtectedApi) {
        return NextResponse.json(
          { success: false, error: "Sesi autentikasi tidak dapat diverifikasi." },
          { status: 401 }
        );
      }
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
