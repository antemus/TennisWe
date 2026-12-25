import { NextResponse, type NextRequest } from "next/server";
import { checkCourtAvailabilityAccess } from "@/lib/courts/auth";
import {
  FACILITY_BY_ID,
  addDays,
  getKstTodayStr,
  getKstTomorrowStr,
  parseYmdParts,
} from "@/lib/courts/facilities";
import {
  fetchAllFacilitiesAvailability,
  fetchFacilityAvailability,
} from "@/lib/courts/fetchers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export async function GET(request: NextRequest) {
  const access = await checkCourtAvailabilityAccess();
  if (!access.allowed) {
    return NextResponse.json(
      { error: access.error },
      { status: access.status, headers: NO_STORE_HEADERS }
    );
  }

  const facilityId = request.nextUrl.searchParams.get("facilityId") || "all";
  const dateStr =
    request.nextUrl.searchParams.get("date") || getKstTomorrowStr();

  if (facilityId !== "all" && !FACILITY_BY_ID[facilityId]) {
    return NextResponse.json(
      { error: "유효하지 않은 테니스장 ID입니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!parseYmdParts(dateStr)) {
    return NextResponse.json(
      { error: "날짜 형식이 올바르지 않습니다 (YYYY-MM-DD)." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const today = getKstTodayStr();
  const minDate = addDays(today, -1);
  const maxDate = addDays(today, 65);
  if (dateStr < minDate || dateStr > maxDate) {
    return NextResponse.json(
      { error: "조회 가능한 날짜 범위를 벗어났습니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const data =
      facilityId === "all"
        ? await fetchAllFacilitiesAvailability(dateStr)
        : await fetchFacilityAvailability(facilityId, dateStr);
    return NextResponse.json(data, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("[api/courts/availability]", facilityId, dateStr, err);
    const message =
      err instanceof Error ? err.message : "빈자리 현황을 불러오지 못했습니다.";
    return NextResponse.json(
      { error: message },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
