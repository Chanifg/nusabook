import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export interface AuthGuardSuccess {
  ok: true;
  user: { id: string; email?: string };
  role: string;
  agentId?: string;
}

export interface AuthGuardFailure {
  ok: false;
  response: NextResponse;
}

export async function requireAuthenticatedUser(): Promise<AuthGuardSuccess | AuthGuardFailure> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: "Sesi tidak valid. Silakan login kembali." },
        { status: 401 }
      ),
    };
  }

  const { data: profile } = (await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle()) as { data: { role?: string } | null };

  return {
    ok: true,
    user: { id: user.id, email: user.email },
    role: profile?.role || "customer",
  };
}

export async function requireSuperAdmin(): Promise<AuthGuardSuccess | AuthGuardFailure> {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth;

  if (auth.role !== "superadmin") {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: "Akses ditolak: Hanya Super Admin yang berwenang." },
        { status: 403 }
      ),
    };
  }

  return auth;
}

export async function requireAgentOwner(
  expectedAgentId?: string
): Promise<AuthGuardSuccess | AuthGuardFailure> {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth;

  if (auth.role === "superadmin" && !expectedAgentId) {
    return auth;
  }

  const supabase = await createClient();
  const { data: agent } = (await supabase
    .from("travel_agents")
    .select("id")
    .eq("owner_id", auth.user.id)
    .maybeSingle()) as { data: { id: string } | null };

  if (!agent) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: "Akses ditolak: Akun bukan mitra agen terdaftar." },
        { status: 403 }
      ),
    };
  }

  if (expectedAgentId && agent.id !== expectedAgentId && auth.role !== "superadmin") {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: "Akses ditolak: Anda tidak memiliki akses ke agen ini." },
        { status: 403 }
      ),
    };
  }

  return {
    ...auth,
    agentId: agent.id,
  };
}
