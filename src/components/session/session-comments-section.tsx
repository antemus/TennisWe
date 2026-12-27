"use client";

import { Flag, MessageSquare, Send, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import {
  COMMENT_REPORT_REASONS,
  MAX_COMMENT_REPORT_DETAIL_LENGTH,
  type CommentReportReason,
} from "@/lib/community";
import { maskDisplayName } from "@/lib/privacy";
import { getErrorMessage } from "@/lib/utils";
import type { DemoRole, SessionComment } from "@/types/domain";

interface SessionCommentsSectionProps {
  slug: string;
  sessionId: number;
  comments: SessionComment[];
  role: DemoRole;
  mode: "live" | "demo";
  currentUserId?: string | null;
  canViewNames: boolean;
}

function formatCommentTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${mm}.${dd} ${hh}:${min}`;
}

export function SessionCommentsSection({
  slug,
  sessionId,
  comments,
  role,
  mode,
  currentUserId,
  canViewNames,
}: SessionCommentsSectionProps) {
  const { addSessionComment, deleteSessionComment, reportSessionComment } = useDemo();
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const [reportingCommentId, setReportingCommentId] = useState<number | null>(null);
  const [reportReason, setReportReason] = useState<CommentReportReason>("abuse");
  const [reportDetail, setReportDetail] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportedIds, setReportedIds] = useState<number[]>([]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitting(true);
    setError(null);
    setNoticeMessage(null);
    try {
      await addSessionComment(slug, sessionId, content.trim());
      setContent("");
    } catch (err) {
      setError(getErrorMessage(err, "댓글 등록 중 오류가 발생했습니다."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(commentId: number) {
    setError(null);
    setNoticeMessage(null);
    try {
      await deleteSessionComment(slug, commentId);
    } catch (err) {
      setError(getErrorMessage(err, "댓글 삭제 중 오류가 발생했습니다."));
    }
  }

  function handleToggleReport(commentId: number) {
    setError(null);
    setNoticeMessage(null);
    if (reportingCommentId === commentId) {
      setReportingCommentId(null);
      return;
    }
    setReportingCommentId(commentId);
    setReportReason("abuse");
    setReportDetail("");
  }

  async function handleSubmitReport(e: FormEvent, commentId: number) {
    e.preventDefault();
    setReportSubmitting(true);
    setError(null);
    setNoticeMessage(null);
    try {
      await reportSessionComment(slug, commentId, reportReason, reportDetail);
      setReportedIds((prev) => (prev.includes(commentId) ? prev : [...prev, commentId]));
      setReportingCommentId(null);
      setReportDetail("");
      setNoticeMessage("신고가 접수되었습니다. 운영진 검토 후 조치됩니다.");
    } catch (err) {
      setError(getErrorMessage(err, "댓글 신고 중 오류가 발생했습니다."));
    } finally {
      setReportSubmitting(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <MessageSquare className="h-4 w-4 text-teal-700" />
          모임 댓글 ({comments.length})
        </h3>
        <span className="text-[11px] text-slate-400">
          도착 안내 · 주차/코트 질문
        </span>
      </div>

      {comments.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-center text-xs text-slate-500">
          아직 댓글이 없습니다. 코트 도착 시간이나 궁금한 점을 남겨 보세요.
        </p>
      ) : (
        <div className="space-y-2">
          {comments.map((comment) => {
            const visibleName =
              canViewNames || comment.isAdmin
                ? comment.authorName
                : maskDisplayName(comment.authorName);
            const isOwnComment =
              mode === "live"
                ? Boolean(currentUserId && comment.authorUserId === currentUserId)
                : comment.authorUserId === `demo:${role}`;
            const canDelete = role === "admin" || isOwnComment;
            const canReport = role !== "anonymous" && !isOwnComment;
            const isReported = reportedIds.includes(comment.id);
            const isReporting = reportingCommentId === comment.id;

            return (
              <div
                key={comment.id}
                className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900">{visibleName}</span>
                    {comment.isAdmin && (
                      <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                        운영진
                      </span>
                    )}
                    {comment.isGuest && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        게스트
                      </span>
                    )}
                    {isReported && (
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                        신고됨
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">
                      {formatCommentTime(comment.createdAt)}
                    </span>
                    {canReport && !isReported && (
                      <button
                        type="button"
                        aria-label="댓글 신고"
                        title="부적절한 댓글 신고"
                        onClick={() => handleToggleReport(comment.id)}
                        className="rounded p-0.5 text-slate-400 transition hover:bg-amber-50 hover:text-amber-700"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        aria-label="댓글 삭제"
                        onClick={() => void handleDelete(comment.id)}
                        className="rounded p-0.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-700">
                  {comment.content}
                </p>

                {isReporting && (
                  <form
                    onSubmit={(e) => void handleSubmitReport(e, comment.id)}
                    className="mt-2 space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5"
                  >
                    <p className="text-[11px] font-bold text-amber-950">댓글 신고</p>
                    <select
                      aria-label="신고 사유"
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value as CommentReportReason)}
                      className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800 outline-none focus:border-amber-500"
                    >
                      {COMMENT_REPORT_REASONS.map((reason) => (
                        <option key={reason.value} value={reason.value}>
                          {reason.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      maxLength={MAX_COMMENT_REPORT_DETAIL_LENGTH}
                      aria-label="신고 상세 내용"
                      value={reportDetail}
                      onChange={(e) => setReportDetail(e.target.value)}
                      placeholder="상세 내용 (선택, 최대 300자)"
                      className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1.5 text-[11px] text-slate-800 outline-none focus:border-amber-500"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReportingCommentId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        취소
                      </button>
                      <button
                        type="submit"
                        disabled={reportSubmitting}
                        className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
                      >
                        {reportSubmitting ? "접수 중..." : "신고 접수"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      {noticeMessage && (
        <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          {noticeMessage}
        </p>
      )}

      {error && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}

      {role === "anonymous" ? (
        <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-center text-[11px] text-slate-500">
          카카오 로그인 후 모임 댓글을 작성할 수 있습니다.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <input
            type="text"
            maxLength={500}
            aria-label="모임 댓글 입력"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="한 줄 댓글을 입력하세요 (최대 500자)"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
          />
          <button
            type="submit"
            disabled={submitting || !content.trim()}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{submitting ? "..." : "등록"}</span>
          </button>
        </form>
      )}
    </section>
  );
}
