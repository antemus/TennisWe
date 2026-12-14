"use client";

import { MessageSquare, Send, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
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
  const { addSessionComment, deleteSessionComment } = useDemo();
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitting(true);
    setError(null);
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
    try {
      await deleteSessionComment(slug, commentId);
    } catch (err) {
      setError(getErrorMessage(err, "댓글 삭제 중 오류가 발생했습니다."));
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
            const canDelete =
              role === "admin" ||
              (mode === "live"
                ? Boolean(currentUserId && comment.authorUserId === currentUserId)
                : comment.authorUserId === `demo:${role}`);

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
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">
                      {formatCommentTime(comment.createdAt)}
                    </span>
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
              </div>
            );
          })}
        </div>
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
