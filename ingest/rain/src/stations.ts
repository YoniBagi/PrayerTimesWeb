/** Station ids. Display names come from the IMS payload at runtime, not from this file. */
export const YAD_BINYAMIN = { lat: 31.7974, lon: 34.82083 };

export const STATIONS = [
  {
    key: "hafetz_haim",
    apiId: 121,
    siteSid: 69,
    govDataId: 138946,
    normalsSheetId: 138947,
  },
  {
    key: "yavne",
    apiId: 74,
    siteSid: 96,
    govDataId: 140198,
    normalsSheetId: 140201,
  },
] as const;

export type Station = (typeof STATIONS)[number];
export type ApiId = Station["apiId"];

export const API_IDS: ApiId[] = STATIONS.map((station) => station.apiId);

export function stationByApiId(apiId: number): Station | undefined {
  return STATIONS.find((station) => station.apiId === apiId);
}

export function stationBySiteSid(siteSid: number): Station | undefined {
  return STATIONS.find((station) => station.siteSid === siteSid);
}

export function stationByGovDataId(govDataId: number): Station | undefined {
  return STATIONS.find((station) => station.govDataId === govDataId);
}

/** Vector labels used by the shared calculation fixtures. */
export function vectorStationMap(): {
  hefetzHaim: { site: number; api: number; other: number };
  kvutzatYavne: { site: number; api: number; other: number };
} {
  const hafetz = stationByApiId(121)!;
  const yavne = stationByApiId(74)!;
  return {
    hefetzHaim: { site: hafetz.siteSid, api: hafetz.apiId, other: hafetz.govDataId },
    kvutzatYavne: { site: yavne.siteSid, api: yavne.apiId, other: yavne.govDataId },
  };
}

export function distanceKm(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
): number {
  const earthKm = 6371;
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const dLat = ((to.lat - from.lat) * Math.PI) / 180;
  const dLon = ((to.lon - from.lon) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const km = 2 * earthKm * Math.asin(Math.min(1, Math.sqrt(h)));
  return Math.floor(km * 10 + 0.5) / 10;
}
