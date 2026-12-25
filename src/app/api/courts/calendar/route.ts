import { NextResponse, type NextRequest } from "next/server";
import { checkCourtAvailabilityAccess } from "@/lib/courts/auth";
import { FACILITY_BY_ID, getKstNow } from "@/lib/courts/facilities";
import { fetchFacilityCalendar } from "@/lib/courts/fetchers";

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

  const facilityId = request.nextUrl.searchParams.get("facilityId") || "";
  const year = Number(request.nextUrl.searchParams.get("year"));
  const month = Number(request.nextUrl.searchParams.get("month"));
  const courtId = request.nextUrl.searchParams.get("courtId") || null;
  const kstNow = getKstNow();

  if (!FACILITY_BY_ID[facilityId]) {
    return NextResponse.json(
      { error: "유효하지 않은 테니스장 ID입니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  if (
    !Number.isInteger(year) ||
    year < kstNow.year - 1 ||
    year > kstNow.year + 1
  ) {
    return NextResponse.json(
      { error: "유효하지 않은 연도입니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return NextResponse.json(
      { error: "유효하지 않은 월입니다." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const data = await fetchFacilityCalendar(facilityId, year, month, courtId);
    return NextResponse.json(data, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("[api/courts/calendar]", facilityId, year, month, err);
    const message =
      err instanceof Error ? err.message : "달력 정보를 불러오지 못했습니다.";
    return NextResponse.json(
      { error: message },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
