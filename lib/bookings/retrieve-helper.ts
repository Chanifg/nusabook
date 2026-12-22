export function normalizePhoneDigits(raw: string | null | undefined): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("08")) {
    return "62" + digits.slice(1);
  }
  if (digits.startsWith("8")) {
    return "62" + digits;
  }
  return digits;
}

export function matchesBookingContact(
  booking: {
    customer_email?: string | null;
    customer_whatsapp?: string | null;
  },
  contactInput: string | null | undefined
): boolean {
  const clean = String(contactInput || "").trim();
  if (!clean) return false;

  if (clean.includes("@")) {
    const targetEmail = String(booking.customer_email || "").trim().toLowerCase();
    return Boolean(targetEmail && targetEmail === clean.toLowerCase());
  }

  const inputDigits = normalizePhoneDigits(clean);
  const storedDigits = normalizePhoneDigits(booking.customer_whatsapp);
  if (inputDigits.length < 10 || storedDigits.length < 10) {
    return false;
  }
  return inputDigits === storedDigits;
}
