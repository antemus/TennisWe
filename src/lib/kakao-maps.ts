"use client";

export interface KakaoLatLng {
  getLat: () => number;
  getLng: () => number;
}

export interface KakaoLatLngBounds {
  extend: (latlng: KakaoLatLng) => void;
  isEmpty: () => boolean;
}

export interface KakaoCustomOverlayInstance {
  setMap: (map: KakaoMapInstance | null) => void;
  setPosition: (latlng: KakaoLatLng) => void;
}

export interface KakaoMapInstance {
  setCenter: (latlng: KakaoLatLng) => void;
  panTo: (latlng: KakaoLatLng) => void;
  setLevel: (level: number) => void;
  relayout: () => void;
  setBounds: (
    bounds: KakaoLatLngBounds,
    paddingTop?: number,
    paddingRight?: number,
    paddingBottom?: number,
    paddingLeft?: number
  ) => void;
}

export interface KakaoMarkerInstance {
  setMap: (map: KakaoMapInstance | null) => void;
  setPosition: (latlng: KakaoLatLng) => void;
}

export interface KakaoPlaceSearchItem {
  id: string;
  place_name: string;
  address_name: string;
  road_address_name: string;
  x: string; // longitude
  y: string; // latitude
  place_url: string;
  category_name?: string;
}

export interface KakaoCoord2AddressResult {
  road_address?: { address_name?: string } | null;
  address?: { address_name?: string } | null;
}

export interface KakaoMapsNamespace {
  load: (callback: () => void) => void;
  LatLng: new (lat: number, lng: number) => KakaoLatLng;
  LatLngBounds: new () => KakaoLatLngBounds;
  CustomOverlay: new (options: {
    position: KakaoLatLng;
    content: HTMLElement;
    map?: KakaoMapInstance;
    yAnchor?: number;
    xAnchor?: number;
    zIndex?: number;
  }) => KakaoCustomOverlayInstance;
  Map: new (
    container: HTMLElement,
    options: { center: KakaoLatLng; level: number }
  ) => KakaoMapInstance;
  Marker: new (options: {
    position: KakaoLatLng;
    map?: KakaoMapInstance;
  }) => KakaoMarkerInstance;
  event: {
    addListener: (
      target: unknown,
      type: string,
      handler: (mouseEvent: { latLng: KakaoLatLng }) => void
    ) => void;
    removeListener: (
      target: unknown,
      type: string,
      handler: (mouseEvent: { latLng: KakaoLatLng }) => void
    ) => void;
  };
  services: {
    Status: {
      OK: string;
      ZERO_RESULT: string;
      ERROR: string;
    };
    Places: new () => {
      keywordSearch: (
        keyword: string,
        callback: (
          result: KakaoPlaceSearchItem[],
          status: string
        ) => void,
        options?: { size?: number }
      ) => void;
    };
    Geocoder: new () => {
      coord2Address: (
        lng: number,
        lat: number,
        callback: (
          result: KakaoCoord2AddressResult[],
          status: string
        ) => void
      ) => void;
    };
  };
}

declare global {
  interface Window {
    kakao?: {
      maps?: KakaoMapsNamespace;
    };
  }
}

export function getKakaoMapApiKey(): string {
  return (
    process.env.NEXT_PUBLIC_KAKAO_MAP_KEY?.trim() ||
    process.env.NEXT_PUBLIC_KAKAO_JS_KEY?.trim() ||
    ""
  );
}

let sdkLoadPromise: Promise<
  | { status: "ready"; maps: KakaoMapsNamespace }
  | { status: "no_key" | "load_failed" }
> | null = null;

export function loadKakaoMapsSdk(): Promise<
  | { status: "ready"; maps: KakaoMapsNamespace }
  | { status: "no_key" | "load_failed" }
> {
  if (typeof window === "undefined") {
    return Promise.resolve({ status: "load_failed" });
  }
  const key = getKakaoMapApiKey();
  if (!key) {
    return Promise.resolve({ status: "no_key" });
  }
  if (window.kakao?.maps?.Map && window.kakao?.maps?.services?.Places) {
    return Promise.resolve({ status: "ready", maps: window.kakao.maps });
  }
  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }

  sdkLoadPromise = new Promise((resolve) => {
    const finishReady = () => {
      const maps = window.kakao?.maps;
      if (!maps || typeof maps.load !== "function") {
        sdkLoadPromise = null;
        resolve({ status: "load_failed" });
        return;
      }
      maps.load(() => {
        const loaded = window.kakao?.maps;
        if (loaded?.Map && loaded?.services?.Places) {
          resolve({ status: "ready", maps: loaded });
        } else {
          sdkLoadPromise = null;
          resolve({ status: "load_failed" });
        }
      });
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-kakao-maps-sdk="true"]'
    );
    if (existing) {
      if (window.kakao?.maps) {
        finishReady();
        return;
      }
      existing.addEventListener("load", finishReady, { once: true });
      existing.addEventListener(
        "error",
        () => {
          existing.remove();
          sdkLoadPromise = null;
          resolve({ status: "load_failed" });
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(
      key
    )}&libraries=services&autoload=false`;
    script.async = true;
    script.dataset.kakaoMapsSdk = "true";
    script.onload = finishReady;
    script.onerror = () => {
      script.remove();
      sdkLoadPromise = null;
      resolve({ status: "load_failed" });
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}
