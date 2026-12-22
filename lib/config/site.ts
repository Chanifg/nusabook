const DEFAULT_CS_WHATSAPP = "6285184709553";
const PLACEHOLDER_CS_WHATSAPP = "6281234567890";

function normalizeWhatsappDigits(raw?: string): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return DEFAULT_CS_WHATSAPP;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

export const SITE_CONFIG = {
  appUrl: (process.env.NEXT_PUBLIC_APP_URL || "https://nusabook.id").replace(/\/+$/, ""),
  csWhatsapp: normalizeWhatsappDigits(process.env.NEXT_PUBLIC_CS_WHATSAPP),
  csEmail: (process.env.NEXT_PUBLIC_CS_EMAIL || "idnusabook@gmail.com").trim(),
  companyName: (process.env.NEXT_PUBLIC_COMPANY_NAME || "Nusabook Indonesia").trim(),
  companyCity: (process.env.NEXT_PUBLIC_COMPANY_CITY || "Magelang, Jawa Tengah").trim(),
  companyAddress: (
    process.env.NEXT_PUBLIC_COMPANY_ADDRESS ||
    "Magelang, Jawa Tengah, Indonesia"
  ).trim(),
} as const;

export function isCustomCsWhatsappConfigured(): boolean {
  const configured = normalizeWhatsappDigits(process.env.NEXT_PUBLIC_CS_WHATSAPP);
  return Boolean(configured && configured !== PLACEHOLDER_CS_WHATSAPP);
}

export function formatCsPhoneDisplay(digits: string = SITE_CONFIG.csWhatsapp): string {
  const clean = normalizeWhatsappDigits(digits);
  if (clean.startsWith("62") && clean.length >= 10) {
    const rest = clean.slice(2);
    return `+62 ${rest.replace(/(\d{3})(\d{4})(\d+)/, "$1-$2-$3")}`;
  }
  return `+${clean}`;
}

export function buildCsWhatsappUrl(message?: string): string {
  const base = `https://wa.me/${SITE_CONFIG.csWhatsapp}`;
  if (!message) return base;
  return `${base}?text=${encodeURIComponent(message)}`;
}

export function buildEticketUrl(bookingCode: string): string {
  return `${SITE_CONFIG.appUrl}/bookings/${encodeURIComponent(bookingCode)}`;
}
