"use client";

import { Bell } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useNotifications } from "@/components/providers/notification-provider";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

interface NotificationBellButtonProps {
  variant?: "light" | "dark";
  className?: string;
}

export function NotificationBellButton({
  variant = "light",
  className,
}: NotificationBellButtonProps) {
  const { user } = useAuth();
  const { unreadCount, openDrawer } = useNotifications();

  if (!isSupabaseConfigured() || !user) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-label={
        unreadCount > 0 ? `알림 ${unreadCount}건` : "알림 열기"
      }
      className={cn(
        "relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition active:scale-[0.96]",
        variant === "dark"
          ? "border border-white/25 bg-white/10 text-white backdrop-blur-xs hover:bg-white/20"
          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
        className
      )}
    >
      <Bell className="h-4 w-4" />
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 flex min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 py-0.2 text-[9px] leading-tight font-extrabold text-white shadow-xs ring-1 ring-white">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </button>
  );
}
