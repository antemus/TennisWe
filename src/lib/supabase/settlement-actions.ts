import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Settlement, SettlementItem } from "@/types/domain";

export async function upsertSettlementLive(
  settlement: Settlement,
  items: SettlementItem[]
) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { data: savedSettlement, error: sErr } = await supabase
    .from("settlements")
    .upsert(
      {
        session_id: settlement.sessionId,
        club_id: settlement.clubId,
        total_amount: settlement.totalAmount,
        breakdown_json: settlement.breakdown,
        rounding_unit: settlement.roundingUnit,
        bank_info: settlement.bankInfo,
        status: settlement.status,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "session_id" }
    )
    .select()
    .single();

  if (sErr || !savedSettlement) {
    return { mode: "live" as const, data: null, error: sErr };
  }

  const rows = items.map((item) => ({
    settlement_id: savedSettlement.id,
    participant_id: item.participantId,
    display_name: item.displayName,
    weight: item.weight,
    amount: item.amount,
    is_paid: item.isPaid,
    paid_at: item.isPaid ? new Date().toISOString() : null,
  }));

  const { error: iErr } = await supabase
    .from("settlement_items")
    .upsert(rows, { onConflict: "settlement_id,participant_id" });

  return { mode: "live" as const, data: savedSettlement, error: iErr };
}

export async function toggleSettlementItemPaidLive(itemId: number, isPaid: boolean) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { data, error } = await supabase
    .from("settlement_items")
    .update({
      is_paid: isPaid,
      paid_at: isPaid ? new Date().toISOString() : null,
    })
    .eq("id", itemId)
    .select()
    .single();

  return { mode: "live" as const, data, error };
}

export async function toggleMembershipDueLive(dueId: number, isPaid: boolean) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { data, error } = await supabase
    .from("membership_dues")
    .update({
      is_paid: isPaid,
      paid_at: isPaid ? new Date().toISOString() : null,
    })
    .eq("id", dueId)
    .select()
    .single();

  return { mode: "live" as const, data, error };
}
