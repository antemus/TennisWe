export const DEFAULT_TWA_PACKAGE_NAME = "kr.co.irunda.tenniswe";

export interface AssetLinkStatement {
  relation: string[];
  target: {
    namespace: "android_app";
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

/**
 * Builds Android Digital Asset Links statements from environment config.
 * Returns an empty list until at least one signing certificate SHA-256 fingerprint is configured.
 */
export function buildAssetLinks(
  packageName?: string | null,
  fingerprintsCsv?: string | null
): AssetLinkStatement[] {
  const fingerprints = Array.from(
    new Set(
      (fingerprintsCsv ?? "")
        .split(/[\s,]+/)
        .map((v) => v.trim())
        .filter(Boolean)
    )
  );

  if (fingerprints.length === 0) {
    return [];
  }

  const cleanPackageName = (packageName ?? "").trim() || DEFAULT_TWA_PACKAGE_NAME;

  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: cleanPackageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
