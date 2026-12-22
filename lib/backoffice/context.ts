import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile, TravelAgent } from "@/types/database.types";

export interface BackofficeContext {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: {
    id: string;
    email?: string;
  };
  profile: Profile | null;
  agent: TravelAgent | null;
}

export const getBackofficeContext = cache(async (): Promise<BackofficeContext> => {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: agent }] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("travel_agents")
      .select("*")
      .eq("owner_id", user.id)
      .maybeSingle(),
  ]);

  if (profile?.role === "customer") {
    redirect("/account");
  }

  return {
    supabase,
    user: { id: user.id, email: user.email },
    profile: (profile as Profile | null) || null,
    agent: (agent as TravelAgent | null) || null,
  };
});
