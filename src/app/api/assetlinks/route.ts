import { NextResponse } from "next/server";
import { buildAssetLinks } from "@/lib/assetlinks";

export const dynamic = "force-dynamic";

export function GET() {
  const statements = buildAssetLinks(
    process.env.TWA_PACKAGE_NAME,
    process.env.TWA_SHA256_CERT_FINGERPRINTS
  );

  return NextResponse.json(statements, {
    headers: {
      "Cache-Control": "public, max-age=300",
    },
  });
}
