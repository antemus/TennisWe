import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourtsAvailabilityClient } from "@/components/courts/courts-availability-client";
import { checkCourtAvailabilityAccess } from "@/lib/courts/auth";
import {
  FACILITIES,
  getKstTodayStr,
  getKstTomorrowStr,
} from "@/lib/courts/facilities";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "울산 테니스 빈자리",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function CourtsAvailabilityPage() {
  const access = await checkCourtAvailabilityAccess();
  if (!access.allowed) {
    notFound();
  }

  return (
    <CourtsAvailabilityClient
      initialMeta={{
        facilities: FACILITIES,
        kstToday: getKstTodayStr(),
        kstTomorrow: getKstTomorrowStr(),
      }}
      shareAccess={
        access.accessType === "share_link"
          ? { expiresAt: access.shareExpiresAt, label: access.shareLabel }
          : null
      }
      canManageAlerts={access.accessType === "member"}
    />
  );
}
