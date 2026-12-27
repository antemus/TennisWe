import type { ClubNotice, ClubSnapshot, SessionComment } from "@/types/domain";

export interface CreateClubNoticeInput {
  title: string;
  content: string;
  isPinned?: boolean;
  authorName: string;
  authorMemberId?: number | null;
  authorUserId?: string | null;
}

export interface UpdateClubNoticeInput {
  title?: string;
  content?: string;
  isPinned?: boolean;
}

export interface CreateSessionCommentInput {
  sessionId: number;
  content: string;
  authorName: string;
  authorMemberId?: number | null;
  authorUserId?: string | null;
  isGuest?: boolean;
  isAdmin?: boolean;
}

/**
 * Sorts club notices with pinned items first, then newest createdAt/id first.
 */
export function sortClubNotices(notices: ClubNotice[]): ClubNotice[] {
  return [...notices].sort((a, b) => {
    if (a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }
    const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return b.id - a.id;
  });
}

function nextNoticeId(notices: ClubNotice[]): number {
  return notices.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

function nextCommentId(comments: SessionComment[]): number {
  return comments.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

export function createClubNoticeInSnapshot(
  snapshot: ClubSnapshot,
  input: CreateClubNoticeInput
): { snapshot: ClubSnapshot; notice: ClubNotice } {
  const title = input.title.trim();
  const content = input.content.trim();
  if (!title) {
    throw new Error("공지 제목을 입력해 주세요.");
  }
  if (!content) {
    throw new Error("공지 내용을 입력해 주세요.");
  }

  const now = new Date().toISOString();
  const currentNotices = snapshot.notices ?? [];
  const notice: ClubNotice = {
    id: nextNoticeId(currentNotices),
    clubId: snapshot.club.id,
    authorUserId: input.authorUserId ?? null,
    authorMemberId: input.authorMemberId ?? null,
    authorName: input.authorName.trim() || "운영진",
    title,
    content,
    isPinned: Boolean(input.isPinned),
    createdAt: now,
    updatedAt: now,
  };

  return {
    snapshot: {
      ...snapshot,
      notices: sortClubNotices([notice, ...currentNotices]),
    },
    notice,
  };
}

export function updateClubNoticeInSnapshot(
  snapshot: ClubSnapshot,
  noticeId: number,
  input: UpdateClubNoticeInput
): ClubSnapshot {
  const currentNotices = snapshot.notices ?? [];
  const target = currentNotices.find((n) => n.id === noticeId);
  if (!target) {
    throw new Error("공지사항을 찾을 수 없습니다.");
  }

  const nextTitle = input.title !== undefined ? input.title.trim() : target.title;
  const nextContent =
    input.content !== undefined ? input.content.trim() : target.content;
  if (!nextTitle) {
    throw new Error("공지 제목을 입력해 주세요.");
  }
  if (!nextContent) {
    throw new Error("공지 내용을 입력해 주세요.");
  }

  const updated: ClubNotice = {
    ...target,
    title: nextTitle,
    content: nextContent,
    isPinned:
      input.isPinned !== undefined ? input.isPinned : target.isPinned,
    updatedAt: new Date().toISOString(),
  };

  return {
    ...snapshot,
    notices: sortClubNotices(
      currentNotices.map((n) => (n.id === noticeId ? updated : n))
    ),
  };
}

export function deleteClubNoticeInSnapshot(
  snapshot: ClubSnapshot,
  noticeId: number
): ClubSnapshot {
  return {
    ...snapshot,
    notices: (snapshot.notices ?? []).filter((n) => n.id !== noticeId),
  };
}

export function addSessionCommentInSnapshot(
  snapshot: ClubSnapshot,
  input: CreateSessionCommentInput
): { snapshot: ClubSnapshot; comment: SessionComment } {
  const content = input.content.trim();
  if (!content) {
    throw new Error("댓글 내용을 입력해 주세요.");
  }
  if (content.length > 500) {
    throw new Error("댓글은 500자 이하로 입력해 주세요.");
  }

  const currentComments = snapshot.sessionComments ?? [];
  const comment: SessionComment = {
    id: nextCommentId(currentComments),
    sessionId: input.sessionId,
    clubId: snapshot.club.id,
    authorUserId: input.authorUserId ?? null,
    authorMemberId: input.authorMemberId ?? null,
    authorName: input.authorName.trim() || "회원",
    isGuest: Boolean(input.isGuest),
    isAdmin: Boolean(input.isAdmin),
    content,
    createdAt: new Date().toISOString(),
  };

  return {
    snapshot: {
      ...snapshot,
      sessionComments: [...currentComments, comment],
    },
    comment,
  };
}

export function deleteSessionCommentInSnapshot(
  snapshot: ClubSnapshot,
  commentId: number
): ClubSnapshot {
  return {
    ...snapshot,
    sessionComments: (snapshot.sessionComments ?? []).filter(
      (c) => c.id !== commentId
    ),
  };
}

/**
 * Builds a shareable club URL, optionally attaching `?code=...` for private club invite links.
 */
export function buildClubInviteShareUrl(
  origin: string,
  slug: string,
  inviteCode?: string | null,
  includeCode = false
): string {
  const baseUrl = `${origin.replace(/\/+$/, "")}/c/${slug}`;
  const trimmedCode = inviteCode?.trim();
  if (!includeCode || !trimmedCode) {
    return baseUrl;
  }
  return `${baseUrl}?code=${encodeURIComponent(trimmedCode)}`;
}

export type CommentReportReason =
  | "spam"
  | "abuse"
  | "inappropriate"
  | "privacy"
  | "other";

export const COMMENT_REPORT_REASONS: readonly {
  value: CommentReportReason;
  label: string;
}[] = [
  { value: "spam", label: "스팸 · 광고" },
  { value: "abuse", label: "욕설 · 비방 · 괴롭힘" },
  { value: "inappropriate", label: "음란 · 부적절한 내용" },
  { value: "privacy", label: "개인정보 노출" },
  { value: "other", label: "기타" },
] as const;

export const MAX_COMMENT_REPORT_DETAIL_LENGTH = 300;

export function isValidCommentReportReason(
  value: unknown
): value is CommentReportReason {
  return (
    value === "spam" ||
    value === "abuse" ||
    value === "inappropriate" ||
    value === "privacy" ||
    value === "other"
  );
}

export function normalizeCommentReportDetail(detail?: string | null): string {
  return (detail ?? "").trim().slice(0, MAX_COMMENT_REPORT_DETAIL_LENGTH);
}
