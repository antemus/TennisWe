"use client";

import {
  ChevronDown,
  ChevronUp,
  Megaphone,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDemo } from "@/components/providers/demo-provider";
import { KakaoShareButton } from "@/components/ui/kakao-share-button";
import { formatClubNoticeShare } from "@/lib/kakao-template";
import { getErrorMessage } from "@/lib/utils";
import type { Club, ClubNotice, DemoRole } from "@/types/domain";

interface ClubNoticesSectionProps {
  slug: string;
  club: Club;
  notices: ClubNotice[];
  role: DemoRole;
}

function formatNoticeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getMonth() + 1}.${date.getDate()}`;
}

export function ClubNoticesSection({
  slug,
  club,
  notices,
  role,
}: ClubNoticesSectionProps) {
  const { createClubNotice, updateClubNotice, deleteClubNotice } = useDemo();
  const isAdmin = role === "admin";

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newPinned, setNewPinned] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editPinned, setEditPinned] = useState(false);

  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [showAll, setShowAll] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (notices.length === 0 && !isAdmin) {
    return null;
  }

  const visibleNotices = showAll ? notices : notices.slice(0, 2);

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      await createClubNotice(slug, {
        title: newTitle.trim(),
        content: newContent.trim(),
        isPinned: newPinned,
      });
      setNewTitle("");
      setNewContent("");
      setNewPinned(true);
      setShowCreateForm(false);
    } catch (err) {
      setFeedback(getErrorMessage(err, "공지 등록 중 오류가 발생했습니다."));
    } finally {
      setSaving(false);
    }
  }

  function startEdit(notice: ClubNotice) {
    setEditingId(notice.id);
    setEditTitle(notice.title);
    setEditContent(notice.content);
    setEditPinned(notice.isPinned);
    setFeedback(null);
  }

  async function handleUpdateSubmit(e: FormEvent) {
    e.preventDefault();
    if (editingId == null) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateClubNotice(slug, editingId, {
        title: editTitle.trim(),
        content: editContent.trim(),
        isPinned: editPinned,
      });
      setEditingId(null);
    } catch (err) {
      setFeedback(getErrorMessage(err, "공지 수정 중 오류가 발생했습니다."));
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePin(notice: ClubNotice) {
    setFeedback(null);
    try {
      await updateClubNotice(slug, notice.id, { isPinned: !notice.isPinned });
    } catch (err) {
      setFeedback(getErrorMessage(err, "고정 상태 변경 중 오류가 발생했습니다."));
    }
  }

  async function handleDelete(notice: ClubNotice) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`"${notice.title}" 공지를 삭제할까요?`)
    ) {
      return;
    }
    setFeedback(null);
    try {
      await deleteClubNotice(slug, notice.id);
    } catch (err) {
      setFeedback(getErrorMessage(err, "공지 삭제 중 오류가 발생했습니다."));
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-300/80 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <Megaphone className="h-4 w-4 text-teal-700" />
          클럽 공지사항 ({notices.length})
        </h2>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setShowCreateForm((v) => !v);
              setFeedback(null);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 ring-1 ring-teal-200 transition hover:bg-teal-100"
          >
            <Plus className="h-3.5 w-3.5" />
            {showCreateForm ? "닫기" : "공지 작성"}
          </button>
        )}
      </div>

      {feedback && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {feedback}
        </p>
      )}

      {showCreateForm && isAdmin && (
        <form
          onSubmit={handleCreateSubmit}
          className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/40 p-3"
        >
          <input
            type="text"
            required
            maxLength={120}
            aria-label="공지 제목"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="공지 제목 (예: 12월 회비 및 코트 변경 안내)"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-teal-600"
          />
          <textarea
            rows={3}
            required
            maxLength={2000}
            aria-label="공지 내용"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="회원·게스트에게 안내할 내용을 입력하세요."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed outline-none focus:border-teal-600"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={newPinned}
                onChange={(e) => setNewPinned(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>상단 고정</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-teal-700 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? "등록 중..." : "공지 등록"}
            </button>
          </div>
        </form>
      )}

      {notices.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-center text-xs text-slate-500">
          아직 등록된 클럽 공지가 없습니다. 회칙이나 회비 안내를 상단에 고정해 보세요.
        </p>
      ) : (
        <div className="space-y-2">
          {visibleNotices.map((notice) => {
            const isEditing = editingId === notice.id;
            const isExpanded = Boolean(expandedIds[notice.id] ?? notice.isPinned);

            if (isEditing && isAdmin) {
              return (
                <form
                  key={notice.id}
                  onSubmit={handleUpdateSubmit}
                  className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/30 p-3"
                >
                  <input
                    type="text"
                    required
                    maxLength={120}
                    aria-label="공지 제목 수정"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-teal-600"
                  />
                  <textarea
                    rows={3}
                    required
                    maxLength={2000}
                    aria-label="공지 내용 수정"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs leading-relaxed outline-none focus:border-teal-600"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={editPinned}
                        onChange={(e) => setEditPinned(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700"
                      />
                      <span>상단 고정</span>
                    </label>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                      >
                        취소
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-lg bg-teal-700 px-3 py-1 text-[11px] font-bold text-white disabled:opacity-60"
                      >
                        {saving ? "저장 중..." : "저장"}
                      </button>
                    </div>
                  </div>
                </form>
              );
            }

            return (
              <div
                key={notice.id}
                className={
                  notice.isPinned
                    ? "rounded-xl border border-teal-200/80 bg-teal-50/40 p-3"
                    : "rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedIds((prev) => ({
                        ...prev,
                        [notice.id]: !isExpanded,
                      }))
                    }
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {notice.isPinned && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-teal-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          <Pin className="h-2.5 w-2.5" />
                          고정
                        </span>
                      )}
                      <span className="text-xs font-bold text-slate-900">
                        {notice.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {notice.authorName} · {formatNoticeDate(notice.createdAt)}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label={isExpanded ? "공지 접기" : "공지 펼치기"}
                    onClick={() =>
                      setExpandedIds((prev) => ({
                        ...prev,
                        [notice.id]: !isExpanded,
                      }))
                    }
                    className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                  >
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {isExpanded && (
                  <div className="mt-2 space-y-2 border-t border-slate-200/60 pt-2">
                    <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700">
                      {notice.content}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <KakaoShareButton
                        title={`[${club.name}] ${notice.title}`}
                        description={notice.content.slice(0, 80)}
                        text={formatClubNoticeShare(club, notice)}
                        url={`/c/${slug}`}
                        label="공지 공유"
                        size="sm"
                        variant="secondary"
                      />
                      {isAdmin && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleTogglePin(notice)}
                            title={notice.isPinned ? "고정 해제" : "상단 고정"}
                            className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            {notice.isPinned ? (
                              <>
                                <PinOff className="h-3 w-3" />
                                고정 해제
                              </>
                            ) : (
                              <>
                                <Pin className="h-3 w-3" />
                                고정
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(notice)}
                            className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            <Pencil className="h-3 w-3" />
                            수정
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(notice)}
                            className="inline-flex items-center gap-0.5 rounded-lg border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            삭제
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {notices.length > 2 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100"
            >
              {showAll
                ? "공지 접기"
                : `공지 전체 보기 (+${notices.length - 2}건)`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
