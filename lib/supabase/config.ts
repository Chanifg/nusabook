export function getSupabasePublicConfig(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";

  if (url && anonKey && !anonKey.startsWith("your-")) {
    return { url, anonKey };
  }

  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !isBuildPhase) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY wajib dikonfigurasi pada environment production."
    );
  }

  return {
    url: url || "https://placeholder-dev.supabase.co",
    anonKey: anonKey || "dev-placeholder-anon-key",
  };
}
