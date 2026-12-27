import { describe, expect, it } from "vitest";
import {
  addSessionCommentInSnapshot,
  buildClubInviteShareUrl,
  createClubNoticeInSnapshot,
  deleteClubNoticeInSnapshot,
  deleteSessionCommentInSnapshot,
  isValidCommentReportReason,
  MAX_COMMENT_REPORT_DETAIL_LENGTH,
  normalizeCommentReportDetail,
  sortClubNotices,
  updateClubNoticeInSnapshot,
} from "@/lib/community";
import { getDemoClubSnapshot } from "@/lib/demo-data";

describe("community helpers", () => {
  it("sorts club notices with pinned items first and newest createdAt first", () => {
    const sorted = sortClubNotices([
      {
        id: 1,
        clubId: 1,
        authorName: "총무",
        title: "일반 공지 오래된 글",
        content: "내용",
        isPinned: false,
        createdAt: "2026-12-01T10:00:00Z",
        updatedAt: "2026-12-01T10:00:00Z",
      },
      {
        id: 2,
        clubId: 1,
        authorName: "방장",
        title: "고정 공지",
        content: "고정 내용",
        isPinned: true,
        createdAt: "2026-12-02T10:00:00Z",
        updatedAt: "2026-12-02T10:00:00Z",
      },
      {
        id: 3,
        clubId: 1,
        authorName: "운영진",
        title: "일반 공지 최신 글",
        content: "최신 내용",
        isPinned: false,
        createdAt: "2026-12-05T10:00:00Z",
        updatedAt: "2026-12-05T10:00:00Z",
      },
    ]);

    expect(sorted.map((n) => n.id)).toEqual([2, 3, 1]);
  });

  it("creates, updates, and deletes club notices in snapshot", () => {
    const base = getDemoClubSnapshot("gangnam-rally");
    expect(base).not.toBeNull();
    if (!base) return;

    const { snapshot: withCreated, notice } = createClubNoticeInSnapshot(base, {
      title: "  연말 회식 안내  ",
      content: "  토요일 모임 후 19시입니다.  ",
      isPinned: true,
      authorName: "랠리킹",
      authorMemberId: 1,
    });

    expect(notice.title).toBe("연말 회식 안내");
    expect(notice.content).toBe("토요일 모임 후 19시입니다.");
    expect(withCreated.notices?.[0].id).toBe(notice.id);

    const updated = updateClubNoticeInSnapshot(withCreated, notice.id, {
      title: "연말 송년회 안내",
      isPinned: false,
    });
    const editedNotice = updated.notices?.find((n) => n.id === notice.id);
    expect(editedNotice?.title).toBe("연말 송년회 안내");
    expect(editedNotice?.isPinned).toBe(false);

    const deleted = deleteClubNoticeInSnapshot(updated, notice.id);
    expect(deleted.notices?.some((n) => n.id === notice.id)).toBe(false);
  });

  it("adds and deletes session comments while enforcing content validation", () => {
    const base = getDemoClubSnapshot("gangnam-rally");
    expect(base).not.toBeNull();
    if (!base) return;

    expect(() =>
      addSessionCommentInSnapshot(base, {
        sessionId: 1,
        content: "   ",
        authorName: "회원",
      })
    ).toThrow("댓글 내용을 입력해 주세요.");

    const { snapshot: withComment, comment } = addSessionCommentInSnapshot(base, {
      sessionId: 1,
      content: "코트 도착했습니다!",
      authorName: "나달팬",
      isGuest: true,
    });

    expect(comment.isGuest).toBe(true);
    expect(
      withComment.sessionComments?.some(
        (c) => c.id === comment.id && c.content === "코트 도착했습니다!"
      )
    ).toBe(true);

    const removed = deleteSessionCommentInSnapshot(withComment, comment.id);
    expect(removed.sessionComments?.some((c) => c.id === comment.id)).toBe(false);
  });

  it("builds invite share URLs with optional query code", () => {
    expect(
      buildClubInviteShareUrl("https://tenniswe.irunda.co.kr/", "my-club", "CLUB-1A2B", true)
    ).toBe("https://tenniswe.irunda.co.kr/c/my-club?code=CLUB-1A2B");

    expect(
      buildClubInviteShareUrl("https://tenniswe.irunda.co.kr", "my-club", "CLUB-1A2B", false)
    ).toBe("https://tenniswe.irunda.co.kr/c/my-club");

    expect(
      buildClubInviteShareUrl("https://tenniswe.irunda.co.kr", "my-club", " ", true)
    ).toBe("https://tenniswe.irunda.co.kr/c/my-club");
  });

  it("validates comment report reasons and normalizes detail length", () => {
    expect(isValidCommentReportReason("spam")).toBe(true);
    expect(isValidCommentReportReason("abuse")).toBe(true);
    expect(isValidCommentReportReason("inappropriate")).toBe(true);
    expect(isValidCommentReportReason("privacy")).toBe(true);
    expect(isValidCommentReportReason("other")).toBe(true);
    expect(isValidCommentReportReason("unknown")).toBe(false);
    expect(isValidCommentReportReason("")).toBe(false);
    expect(isValidCommentReportReason(null)).toBe(false);

    expect(normalizeCommentReportDetail("  신고 사유입니다.  ")).toBe("신고 사유입니다.");
    expect(normalizeCommentReportDetail("a".repeat(350))).toHaveLength(
      MAX_COMMENT_REPORT_DETAIL_LENGTH
    );
    expect(normalizeCommentReportDetail(undefined)).toBe("");
  });
});
