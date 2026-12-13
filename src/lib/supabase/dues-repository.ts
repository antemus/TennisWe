import type { CreateLedgerEntryInput } from "@/lib/settlement";
import {
  getSupabaseClientOrThrow,
  isMissingSchemaError,
} from "@/lib/supabase/client-helper";
import type { ClubMember } from "@/types/domain";

const DUES_MIGRATION_HINT =
  "202612140001_dues_management_and_ledger.sql 마이그레이션을 적용해 주세요.";

export async function createMembershipDuesPeriodDb(
  clubId: number,
  periodKey: string,
  members: ClubMember[],
  amount: number
): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const activeMembers = members.filter((m) => m.status === "active");
  if (activeMembers.length === 0) return;

  const rows = activeMembers.map((m) => ({
    club_id: clubId,
    period_key: periodKey.trim(),
    member_id: m.id,
    amount: Math.floor(amount),
    is_paid: false,
  }));

  const { error } = await supabase.from("membership_dues").insert(rows);
  if (error) throw new Error(error.message);
}

export async function toggleMembershipDueDb(
  dueId: number,
  nextPaid: boolean
): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const paidAt = nextPaid ? new Date().toISOString() : null;
  const payload: {
    is_paid: boolean;
    paid_at: string | null;
    payment_requested?: boolean;
  } = {
    is_paid: nextPaid,
    paid_at: paidAt,
    ...(nextPaid ? { payment_requested: false } : {}),
  };

  let { error } = await supabase
    .from("membership_dues")
    .update(payload)
    .eq("id", dueId);

  if (isMissingSchemaError(error, "payment_requested")) {
    const retry = await supabase
      .from("membership_dues")
      .update({ is_paid: nextPaid, paid_at: paidAt })
      .eq("id", dueId);
    error = retry.error;
  }

  if (error) throw new Error(error.message);
}

export async function applyDuesDepositMatchesDb(dueIds: number[]): Promise<void> {
  if (dueIds.length === 0) return;
  const supabase = getSupabaseClientOrThrow();
  const paidAt = new Date().toISOString();

  let { error } = await supabase
    .from("membership_dues")
    .update({
      is_paid: true,
      paid_at: paidAt,
      payment_requested: false,
    })
    .in("id", dueIds);

  if (isMissingSchemaError(error, "payment_requested")) {
    const retry = await supabase
      .from("membership_dues")
      .update({ is_paid: true, paid_at: paidAt })
      .in("id", dueIds);
    error = retry.error;
  }

  if (error) throw new Error(error.message);
}

export async function requestMembershipDuePaymentDb(dueId: number): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase.rpc("request_membership_due_payment", {
    p_due_id: dueId,
  });
  if (error) {
    if (isMissingSchemaError(error, "request_membership_due_payment")) {
      throw new Error(`회비 입금 확인요청을 사용하려면 ${DUES_MIGRATION_HINT}`);
    }
    throw new Error(error.message);
  }
}

export async function updateMembershipDueDb(
  dueId: number,
  input: { amount?: number; note?: string }
): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const payload: { amount?: number; note?: string } = {};
  if (input.amount !== undefined) payload.amount = Math.floor(input.amount);
  if (input.note !== undefined) payload.note = input.note.trim();

  let { error } = await supabase
    .from("membership_dues")
    .update(payload)
    .eq("id", dueId);

  if (isMissingSchemaError(error, "note") && payload.amount !== undefined) {
    const retry = await supabase
      .from("membership_dues")
      .update({ amount: payload.amount })
      .eq("id", dueId);
    error = retry.error;
  }

  if (error) throw new Error(error.message);
}

export async function bulkUpdatePeriodDuesAmountDb(
  clubId: number,
  periodKey: string,
  amount: number,
  onlyUnpaid = true
): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  let query = supabase
    .from("membership_dues")
    .update({ amount: Math.floor(amount) })
    .eq("club_id", clubId)
    .eq("period_key", periodKey);

  if (onlyUnpaid) {
    query = query.eq("is_paid", false);
  }

  const { error } = await query;
  if (error) throw new Error(error.message);
}

export async function addMemberToDuesPeriodDb(
  clubId: number,
  periodKey: string,
  memberId: number,
  amount: number,
  note = ""
): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const cleanPeriod = periodKey.trim();
  const cleanAmount = Math.floor(amount);

  let { error } = await supabase.from("membership_dues").insert({
    club_id: clubId,
    period_key: cleanPeriod,
    member_id: memberId,
    amount: cleanAmount,
    is_paid: false,
    payment_requested: false,
    note: note.trim(),
  });

  if (
    isMissingSchemaError(error, "note") ||
    isMissingSchemaError(error, "payment_requested")
  ) {
    const retry = await supabase.from("membership_dues").insert({
      club_id: clubId,
      period_key: cleanPeriod,
      member_id: memberId,
      amount: cleanAmount,
      is_paid: false,
    });
    error = retry.error;
  }

  if (error) throw new Error(error.message);
}

export async function removeMembershipDueDb(dueId: number): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase
    .from("membership_dues")
    .delete()
    .eq("id", dueId);
  if (error) throw new Error(error.message);
}

export async function addClubLedgerEntryDb(
  clubId: number,
  userId: string | null | undefined,
  input: CreateLedgerEntryInput
): Promise<void> {
  await addClubLedgerEntriesBulkDb(clubId, userId, [input]);
}

export async function addClubLedgerEntriesBulkDb(
  clubId: number,
  userId: string | null | undefined,
  inputs: CreateLedgerEntryInput[]
): Promise<void> {
  if (inputs.length === 0) return;

  const supabase = getSupabaseClientOrThrow();
  const rows = inputs.map((input) => ({
    club_id: clubId,
    entry_type: input.entryType,
    category: input.category.trim() || "기타",
    title: input.title.trim(),
    amount: Math.floor(input.amount),
    occurred_on: input.occurredOn,
    note: input.note?.trim() || "",
    created_by: userId ?? null,
  }));

  const { error } = await supabase.from("club_ledger_entries").insert(rows);
  if (error) {
    if (isMissingSchemaError(error, "club_ledger_entries")) {
      throw new Error(`회비 장부를 사용하려면 ${DUES_MIGRATION_HINT}`);
    }
    throw new Error(error.message);
  }
}

export async function deleteClubLedgerEntryDb(entryId: number): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase
    .from("club_ledger_entries")
    .delete()
    .eq("id", entryId);
  if (error) throw new Error(error.message);
}
