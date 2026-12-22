import crypto from "node:crypto";

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function getBookingSigningSecret(): string {
  const configured =
    process.env.BOOKING_ACCESS_SECRET ||
    process.env.PDP_ENCRYPTION_KEY ||
    (process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY !== "your-service-role-key"
      ? process.env.SUPABASE_SERVICE_ROLE_KEY
      : "");

  if (configured && configured.length >= 16) {
    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "BOOKING_ACCESS_SECRET atau PDP_ENCRYPTION_KEY wajib dikonfigurasi di mode production."
    );
  }

  return "nusabook_dev_only_booking_token_secret_32b";
}

/**
 * Generates an 8-character cryptographically random booking code suffix
 * formatted as NSB-YYYYMMDD-XXXXXXXX.
 */
export function generateSecureBookingCode(now: Date = new Date()): string {
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");
  const bytes = crypto.randomBytes(8);
  let suffix = "";
  for (let i = 0; i < 8; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `NSB-${dateStr}-${suffix}`;
}

export function getBookingAccessCookieName(bookingCode: string): string {
  const cleanCode = bookingCode.replace(/[^A-Za-z0-9_-]/g, "_");
  return `nb_booking_${cleanCode}`;
}

export function signBookingToken(bookingCode: string): string {
  const normalized = bookingCode.trim().toUpperCase();
  return crypto
    .createHmac("sha256", getBookingSigningSecret())
    .update(`booking:${normalized}`)
    .digest("hex");
}

export function verifyBookingToken(
  bookingCode: string,
  providedToken: string | null | undefined
): boolean {
  if (!bookingCode || !providedToken || typeof providedToken !== "string") {
    return false;
  }
  const cleanProvided = providedToken.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanProvided)) {
    return false;
  }
  const expected = signBookingToken(bookingCode).toLowerCase();
  const bufA = Buffer.from(cleanProvided, "utf8");
  const bufB = Buffer.from(expected, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function extractBookingTokenFromRequest(
  request: Request,
  bookingCode: string
): string | null {
  try {
    const url = new URL(request.url);
    const queryToken = url.searchParams.get("token");
    if (queryToken) return queryToken;
  } catch {
    // ignore URL parse failure
  }

  const headerToken = request.headers.get("x-booking-token");
  if (headerToken) return headerToken;

  const cookieHeader = request.headers.get("cookie") || "";
  if (cookieHeader) {
    const cookieName = getBookingAccessCookieName(bookingCode);
    const pairs = cookieHeader.split(";");
    for (const part of pairs) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (name === cookieName) {
        return decodeURIComponent(val);
      }
    }
  }

  return null;
}
