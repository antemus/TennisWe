import { createServerSupabaseClient } from "@/lib/supabase/server";

export type CourtAvailabilityAccessResult =
  | { allowed: true; userId: string }
  | { allowed: false; status: 401 | 403 | 404; error: string };

export async function checkCourtAvailabilityAccess(): Promise<CourtAvailabilityAccessResult> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      allowed: false,
      status: 404,
      error: "Supabase가 설정되지 않았습니다.",
    };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      allowed: false,
      status: 401,
      error: "로그인이 필요합니다.",
    };
  }

  const { data, error: rpcError } = await supabase.rpc(
    "has_court_availability_access"
  );

  if (!rpcError && data === true) {
    return {
      allowed: true,
      userId: user.id,
    };
  }

  return {
    allowed: false,
    status: 403,
    error: "코트 빈자리 조회 권한이 없습니다.",
  };
}
