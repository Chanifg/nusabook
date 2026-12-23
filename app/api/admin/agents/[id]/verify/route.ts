import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient, requireSuperAdmin } from "@/lib/admin/auth";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const notes = body.notes || "Diperbarui oleh Super Admin Platform";

    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (body.verified !== undefined) {
      updatePayload.is_verified = Boolean(body.verified);
    } else if (body.isActive === undefined) {
      updatePayload.is_verified = true;
    }

    if (body.isActive !== undefined) {
      updatePayload.is_active = Boolean(body.isActive);
    }

    const db = createAdminServiceClient() || (await createClient());
    const { data, error } = (await db
      .from("travel_agents")
      .update(updatePayload as any)
      .eq("id", id)
      .select("id, owner_id, business_name, is_verified, is_active")
      .single()) as any;

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 }
      );
    }

    // Keep owner's profile verification_status in sync with travel_agents.is_verified
    if (updatePayload.is_verified !== undefined && data?.owner_id) {
      await (db.from("profiles") as any)
        .update({
          verification_status: updatePayload.is_verified ? "VERIFIED" : "PENDING",
          verified_at: updatePayload.is_verified ? new Date().toISOString() : null,
          verified_by: updatePayload.is_verified ? auth.userId : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.owner_id);
    }

    revalidatePath("/admin");
    revalidatePath("/dashboard");

    return NextResponse.json({
      success: true,
      message: `Status mitra ${data?.business_name || id} berhasil diperbarui`,
      agent: data,
      notes,
      actorId: auth.userId,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
