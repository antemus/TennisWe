import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { CreateSessionInput, SubmitGuestRequestInput } from "@/lib/session-engine";

export async function joinSessionLive(sessionId: number) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { data, error } = await supabase.rpc("join_session", {
    p_session_id: sessionId,
  });
  return { mode: "live" as const, data, error };
}

export async function cancelSessionLive(sessionId: number) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { data, error } = await supabase.rpc("cancel_session", {
    p_session_id: sessionId,
  });
  return { mode: "live" as const, data, error };
}

export async function submitGuestRequestLive(
  clubId: number,
  input: SubmitGuestRequestInput
) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { data, error } = await supabase
    .from("guest_requests")
    .insert({
      club_id: clubId,
      session_id: input.sessionId,
      name: input.name.trim(),
      gender: input.gender,
      ntrp: input.ntrp,
      career_months: input.careerMonths,
      phone_last4: input.phoneLast4,
      note: input.note,
    })
    .select()
    .single();

  return { mode: "live" as const, data, error };
}

export async function createSessionLive(clubId: number, input: CreateSessionInput) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { data, error } = await supabase
    .from("sessions")
    .insert({
      club_id: clubId,
      type: input.type,
      title: input.title.trim(),
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      location: input.location.trim(),
      court_info: input.courtInfo.trim(),
      court_count: input.courtCount,
      capacity: input.capacity,
      min_ntrp: input.minNtrp ?? null,
      max_ntrp: input.maxNtrp ?? null,
      member_fee: input.memberFee,
      guest_fee: input.guestFee,
      notice: input.notice ?? "",
      status: "open",
    })
    .select()
    .single();

  return { mode: "live" as const, data, error };
}
