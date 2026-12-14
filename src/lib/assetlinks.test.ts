import { describe, expect, it } from "vitest";
import { buildAssetLinks, DEFAULT_TWA_PACKAGE_NAME } from "./assetlinks";

describe("buildAssetLinks", () => {
  it("returns an empty array when fingerprints are not configured", () => {
    expect(buildAssetLinks()).toEqual([]);
    expect(buildAssetLinks(DEFAULT_TWA_PACKAGE_NAME, "")).toEqual([]);
    expect(buildAssetLinks(DEFAULT_TWA_PACKAGE_NAME, "   \n , ")).toEqual([]);
  });

  it("builds a valid Android TWA statement with default package name", () => {
    const fp = "AA:BB:CC:DD:EE:FF";
    expect(buildAssetLinks(undefined, fp)).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: DEFAULT_TWA_PACKAGE_NAME,
          sha256_cert_fingerprints: [fp],
        },
      },
    ]);
  });

  it("trims, deduplicates, and supports custom package names", () => {
    const fp1 = "11:22:33:44";
    const fp2 = "55:66:77:88";
    expect(
      buildAssetLinks("  com.example.tenniswe  ", `${fp1}, ${fp2}\n${fp1}`)
    ).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.example.tenniswe",
          sha256_cert_fingerprints: [fp1, fp2],
        },
      },
    ]);
  });
});
