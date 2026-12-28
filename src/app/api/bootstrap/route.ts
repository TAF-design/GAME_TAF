import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

function buildConfig(row: any) {
  const rawData =
    row?.data && typeof row.data === "object" && !Array.isArray(row.data)
      ? row.data
      : {};
  const paymentObj =
    rawData.payment &&
    typeof rawData.payment === "object" &&
    !Array.isArray(rawData.payment)
      ? rawData.payment
      : {};

  const rowWithoutData =
    row && typeof row === "object"
      ? Object.fromEntries(Object.entries(row).filter(([k]) => k !== "data"))
      : {};

  const qrisUrl = String(
    rawData.qris_image_url ||
      rawData.qris_url ||
      paymentObj.qris_image_url ||
      paymentObj.qris_url ||
      rowWithoutData.qris_image_url ||
      rowWithoutData.qris_url ||
      ""
  ).trim();

  const mergedPayment = {
    ...paymentObj,
    ...(qrisUrl ? { qris_url: qrisUrl, qris_image_url: qrisUrl } : {}),
  };

  return {
    ...rowWithoutData,
    ...rawData,
    payment: mergedPayment,
    ...(qrisUrl ? { qris_url: qrisUrl, qris_image_url: qrisUrl } : {}),
  };
}

export async function GET(req: NextRequest) {
  try {
    const playerId =
      req.nextUrl.searchParams.get("playerId")?.trim() ||
      req.nextUrl.searchParams.get("userId")?.trim() ||
      "";

    const { data: byDefault } = await supabaseAdmin
      .from("app_config")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    let configRow = byDefault;
    if (!configRow) {
      const { data: fallbackRow } = await supabaseAdmin
        .from("app_config")
        .select("*")
        .limit(1)
        .maybeSingle();
      configRow = fallbackRow;
    }

    const config = buildConfig(configRow);

    if (!playerId) {
      return NextResponse.json(
        {
          ok: true,
          config,
          payment: config.payment,
          profile: null,
          queue: [],
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const { data: rawProfile, error } = await supabaseAdmin
      .from("profiles")
      .select(
        "id, phone_wa, full_name, deposit_balance, ad_reward_balance, coins, ref_code, referred_by, ref_earned_idr, ref_earned_coins, payout_method, payout_number, payout_holder, payout_locked"
      )
      .eq("id", playerId)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const profile = rawProfile
      ? {
          id: rawProfile.id,
          phone_wa: rawProfile.phone_wa,
          full_name: rawProfile.full_name,
          deposit_balance: Number(rawProfile.deposit_balance ?? 0),
          ad_reward_balance: Number(rawProfile.ad_reward_balance ?? 0),
          coins: Number(rawProfile.coins ?? 0),
          ref_code: rawProfile.ref_code ?? "",
          referred_by: rawProfile.referred_by ?? null,
          ref_earned_idr: Number(rawProfile.ref_earned_idr ?? 0),
          ref_earned_coins: Number(rawProfile.ref_earned_coins ?? 0),
          payout_method: rawProfile.payout_method ?? "SHOPEEPAY",
          payout_number: rawProfile.payout_number ?? "",
          payout_holder: rawProfile.payout_holder ?? "",
          payout_locked: Boolean(rawProfile.payout_locked),
        }
      : null;

    let queue: any[] = [];
    const { data: queueRows, error: queueError } = await supabaseAdmin
      .from("queue")
      .select("id, kind, method, amount, wd_source, status")
      .eq("player_id", playerId)
      .limit(25);

    if (!queueError && Array.isArray(queueRows)) {
      queue = queueRows;
    }

    return NextResponse.json(
      {
        ok: true,
        config,
        payment: config.payment,
        profile,
        queue,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
