import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Match } from "@/types/domain";

export async function saveSessionBracketLive(sessionId: number, matches: Match[]) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { error: deleteErr } = await supabase
    .from("matches")
    .delete()
    .eq("session_id", sessionId);

  if (deleteErr) {
    return { mode: "live" as const, data: null, error: deleteErr };
  }

  for (const match of matches) {
    const { data: insertedMatch, error: matchErr } = await supabase
      .from("matches")
      .insert({
        session_id: sessionId,
        round_no: match.roundNo,
        court_no: match.courtNo,
        format: match.format,
        status: match.status,
      })
      .select()
      .single();

    if (matchErr || !insertedMatch) {
      return { mode: "live" as const, data: null, error: matchErr };
    }

    const playerRows = match.players.map((p) => ({
      match_id: insertedMatch.id,
      participant_id: p.participantId,
      team: p.team,
      slot: p.slot,
    }));

    const { error: playersErr } = await supabase.from("match_players").insert(playerRows);
    if (playersErr) {
      return { mode: "live" as const, data: null, error: playersErr };
    }
  }

  return { mode: "live" as const, data: true, error: null };
}

export async function recordMatchScoreLive(
  matchId: number,
  teamAScore: number,
  teamBScore: number
) {
  if (!isSupabaseConfigured()) {
    return { mode: "demo" as const, data: null, error: null };
  }
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return { mode: "demo" as const, data: null, error: null };

  const { data, error } = await supabase
    .from("matches")
    .update({
      team_a_score: teamAScore,
      team_b_score: teamBScore,
      status: "completed",
      updated_at: new Date().toISOString(),
    })
    .eq("id", matchId)
    .select()
    .single();

  return { mode: "live" as const, data, error };
}
