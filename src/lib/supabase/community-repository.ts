import {
  isValidCommentReportReason,
  normalizeCommentReportDetail,
  type CommentReportReason,
} from "@/lib/community";
import { getSupabaseClientOrThrow, isMissingSchemaError } from "@/lib/supabase/client-helper";
import type { ClubNotice, SessionComment } from "@/types/domain";

interface RawClubNoticeRow {
  id: number;
  club_id: number;
  author_user_id: string | null;
  author_member_id: number | null;
  author_name: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

interface RawSessionCommentRow {
  id: number;
  session_id: number;
  club_id: number;
  author_user_id: string | null;
  author_member_id: number | null;
  author_name: string;
  is_guest: boolean;
  is_admin: boolean;
  content: string;
  created_at: string;
}

function mapClubNoticeRow(row: RawClubNoticeRow): ClubNotice {
  return {
    id: row.id,
    clubId: row.club_id,
    authorUserId: row.author_user_id,
    authorMemberId: row.author_member_id,
    authorName: row.author_name,
    title: row.title,
    content: row.content,
    isPinned: Boolean(row.is_pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSessionCommentRow(row: RawSessionCommentRow): SessionComment {
  return {
    id: row.id,
    sessionId: row.session_id,
    clubId: row.club_id,
    authorUserId: row.author_user_id,
    authorMemberId: row.author_member_id,
    authorName: row.author_name,
    isGuest: Boolean(row.is_guest),
    isAdmin: Boolean(row.is_admin),
    content: row.content,
    createdAt: row.created_at,
  };
}

export async function createClubNoticeDb(
  clubId: number,
  input: {
    title: string;
    content: string;
    isPinned?: boolean;
    authorName: string;
    authorMemberId?: number | null;
    authorUserId?: string | null;
  }
): Promise<ClubNotice> {
  const title = input.title.trim();
  const content = input.content.trim();
  if (!title) {
    throw new Error("공지 제목을 입력해 주세요.");
  }
  if (!content) {
    throw new Error("공지 내용을 입력해 주세요.");
  }

  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase
    .from("club_notices")
    .insert({
      club_id: clubId,
      author_user_id: input.authorUserId ?? null,
      author_member_id: input.authorMemberId ?? null,
      author_name: input.authorName.trim() || "운영진",
      title,
      content,
      is_pinned: Boolean(input.isPinned),
    })
    .select("*")
    .single();

  if (error || !data) {
    const msg = error?.message ?? "공지 등록에 실패했습니다.";
    if (isMissingSchemaError(error, "club_notices")) {
      throw new Error(
        `공지사항 테이블 오류(${msg}). Supabase SQL Editor에서 202612140006_notices_comments_recruitment_join.sql을 실행해 주세요.`
      );
    }
    throw new Error(msg);
  }

  return mapClubNoticeRow(data as RawClubNoticeRow);
}

export async function updateClubNoticeDb(
  noticeId: number,
  input: {
    title?: string;
    content?: string;
    isPinned?: boolean;
  }
): Promise<void> {
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (input.title !== undefined) {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error("공지 제목을 입력해 주세요.");
    }
    patch.title = cleanTitle;
  }
  if (input.content !== undefined) {
    const cleanContent = input.content.trim();
    if (!cleanContent) {
      throw new Error("공지 내용을 입력해 주세요.");
    }
    patch.content = cleanContent;
  }
  if (input.isPinned !== undefined) {
    patch.is_pinned = Boolean(input.isPinned);
  }

  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase
    .from("club_notices")
    .update(patch)
    .eq("id", noticeId);

  if (error) {
    if (isMissingSchemaError(error, "club_notices")) {
      throw new Error(
        `공지사항 수정 오류(${error.message}). 202612140006_notices_comments_recruitment_join.sql을 실행해 주세요.`
      );
    }
    throw new Error(error.message);
  }
}

export async function deleteClubNoticeDb(noticeId: number): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase
    .from("club_notices")
    .delete()
    .eq("id", noticeId);

  if (error) {
    if (isMissingSchemaError(error, "club_notices")) {
      throw new Error(
        `공지사항 삭제 오류(${error.message}). 202612140006_notices_comments_recruitment_join.sql을 실행해 주세요.`
      );
    }
    throw new Error(error.message);
  }
}

export async function addSessionCommentDb(
  clubId: number,
  sessionId: number,
  input: {
    content: string;
    authorName: string;
    authorMemberId?: number | null;
    authorUserId: string;
    isGuest?: boolean;
    isAdmin?: boolean;
  }
): Promise<SessionComment> {
  const content = input.content.trim();
  if (!content) {
    throw new Error("댓글 내용을 입력해 주세요.");
  }
  if (content.length > 500) {
    throw new Error("댓글은 500자 이하로 입력해 주세요.");
  }

  const supabase = getSupabaseClientOrThrow();
  const { data, error } = await supabase
    .from("session_comments")
    .insert({
      club_id: clubId,
      session_id: sessionId,
      author_user_id: input.authorUserId,
      author_member_id: input.authorMemberId ?? null,
      author_name: input.authorName.trim() || "회원",
      is_guest: Boolean(input.isGuest),
      is_admin: Boolean(input.isAdmin),
      content,
    })
    .select("*")
    .single();

  if (error || !data) {
    const msg = error?.message ?? "댓글 등록에 실패했습니다.";
    if (isMissingSchemaError(error, "session_comments")) {
      throw new Error(
        `댓글 테이블 오류(${msg}). Supabase SQL Editor에서 202612140006_notices_comments_recruitment_join.sql을 실행해 주세요.`
      );
    }
    throw new Error(msg);
  }

  return mapSessionCommentRow(data as RawSessionCommentRow);
}

export async function deleteSessionCommentDb(commentId: number): Promise<void> {
  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase
    .from("session_comments")
    .delete()
    .eq("id", commentId);

  if (error) {
    if (isMissingSchemaError(error, "session_comments")) {
      throw new Error(
        `댓글 삭제 오류(${error.message}). 202612140006_notices_comments_recruitment_join.sql을 실행해 주세요.`
      );
    }
    throw new Error(error.message);
  }
}

export async function reportSessionCommentDb(
  commentId: number,
  reason: CommentReportReason,
  detail?: string
): Promise<void> {
  if (!isValidCommentReportReason(reason)) {
    throw new Error("유효한 신고 사유를 선택해 주세요.");
  }

  const supabase = getSupabaseClientOrThrow();
  const { error } = await supabase.rpc("report_session_comment", {
    p_comment_id: commentId,
    p_reason: reason,
    p_detail: normalizeCommentReportDetail(detail),
  });

  if (error) {
    if (isMissingSchemaError(error, "report_session_comment")) {
      throw new Error(
        `댓글 신고 기능 오류(${error.message}). Supabase SQL Editor에서 202612270001_play_store_compliance.sql을 실행해 주세요.`
      );
    }
    throw new Error(error.message);
  }
}
