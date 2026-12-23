import { NextResponse } from "next/server";
import { createAdminServiceClient } from "@/lib/admin/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const accountType = body.accountType === "partner" ? "partner" : "customer";
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const fullName = String(body.fullName || "").trim();
    const phoneNumber = String(body.phoneNumber || "").trim();

    if (!email || !password || !fullName || !phoneNumber) {
      return NextResponse.json(
        { success: false, error: "Nama lengkap, email, nomor WhatsApp, dan kata sandi wajib diisi." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { success: false, error: "Kata sandi minimal 6 karakter." },
        { status: 400 }
      );
    }

    const admin = createAdminServiceClient();
    if (!admin) {
      return NextResponse.json(
        { success: false, error: "Konfigurasi server pendaftaran belum lengkap (SUPABASE_SERVICE_ROLE_KEY)." },
        { status: 500 }
      );
    }

    const role = accountType === "partner" ? "agent_owner" : "customer";

    // Partner-specific validation before creating auth user
    let partnerPayload: Record<string, unknown> | null = null;
    if (accountType === "partner") {
      const businessName = String(body.businessName || "").trim();
      const slug = String(body.slug || "").trim().toLowerCase();
      const officeAddress = String(body.officeAddress || "").trim();
      const city = String(body.city || "").trim();
      const businessWhatsapp = String(body.businessWhatsapp || "").trim();
      const bankName = String(body.bankName || "").trim();
      const bankAccountNumber = String(body.bankAccountNumber || "").trim();
      const bankAccountName = String(body.bankAccountName || "").trim();
      const description = String(body.description || "").trim() || null;

      if (
        !businessName ||
        !slug ||
        !officeAddress ||
        !city ||
        !businessWhatsapp ||
        !bankName ||
        !bankAccountNumber ||
        !bankAccountName
      ) {
        return NextResponse.json(
          { success: false, error: "Semua kolom bertanda bintang (*) pada informasi bisnis wajib diisi." },
          { status: 400 }
        );
      }

      const { data: existingSlug } = await (admin.from("travel_agents") as any)
        .select("id")
        .eq("slug", slug)
        .maybeSingle();

      if (existingSlug) {
        return NextResponse.json(
          { success: false, error: "Slug URL storefront sudah digunakan oleh agen lain. Silakan pilih slug lain." },
          { status: 409 }
        );
      }

      partnerPayload = {
        business_name: businessName,
        slug,
        office_address: officeAddress,
        city,
        whatsapp_number: businessWhatsapp,
        bank_name: bankName,
        bank_account_number: bankAccountNumber,
        bank_account_name: bankAccountName,
        description,
        is_verified: false,
        is_active: true,
      };
    }

    // Create auth user directly with email_confirm: true (avoids Supabase Free 2-email/hr SMTP rate limit)
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone_number: phoneNumber,
        role,
      },
    });

    if (createError || !created?.user) {
      const msg = createError?.message || "";
      if (/already|registered|exists|duplicate/i.test(msg)) {
        return NextResponse.json(
          { success: false, error: "Email ini sudah terdaftar. Silakan masuk ke akun Anda." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { success: false, error: msg || "Pendaftaran akun gagal. Silakan coba lagi." },
        { status: 400 }
      );
    }

    const userId = created.user.id;

    // Upsert profile row
    const { error: profileError } = await (admin.from("profiles") as any).upsert(
      {
        id: userId,
        full_name: fullName,
        phone_number: phoneNumber,
        role,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    if (profileError) {
      await admin.auth.admin.deleteUser(userId).catch(() => null);
      return NextResponse.json(
        { success: false, error: `Gagal membuat profil pengguna: ${profileError.message}` },
        { status: 500 }
      );
    }

    // Insert travel_agents row for partner accounts
    if (partnerPayload) {
      const { error: agentError } = await (admin.from("travel_agents") as any).insert({
        owner_id: userId,
        ...partnerPayload,
      });

      if (agentError) {
        await (admin.from("profiles") as any).delete().eq("id", userId);
        await admin.auth.admin.deleteUser(userId).catch(() => null);
        return NextResponse.json(
          { success: false, error: `Gagal menyimpan data agen travel: ${agentError.message}` },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      userId,
      role,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan saat mendaftarkan akun.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
