import { getWithPolicy, IMS_XML_HEADERS, type Transport } from "./http.ts";
import { API_IDS } from "./stations.ts";
import { xmlWinterTimeToInstant } from "./time.ts";

export const XML_URL = "https://ims.gov.il/sites/default/files/ims_data/xml_files/imslasthour.xml";

export interface XmlReading {
  at: string;
  mm: number;
}

export interface XmlParse {
  stations: Record<number, XmlReading[]>;
}

export async function fetchRecent(transport?: Transport): Promise<XmlParse> {
  const response = await getWithPolicy(XML_URL, IMS_XML_HEADERS, { transport });
  return parseXml(response.body);
}

export function parseXml(body: string): XmlParse {
  if (!body.includes("<RealTimeData")) throw new Error("XML response is not IMS real-time data");
  const stations: Record<number, XmlReading[]> = {};
  for (const id of API_IDS) stations[id] = [];
  const blocks = body.matchAll(/<Observation>([\s\S]*?)<\/Observation>/g);
  for (const match of blocks) {
    const block = match[1];
    const num = /<stn_num>(\d+)<\/stn_num>/.exec(block)?.[1];
    if (!num || !(Number(num) in stations)) continue;
    const time = /<time_obs>([^<]*)<\/time_obs>/.exec(block)?.[1]?.trim() ?? "";
    const rainMatch = /<Rain(?:\s*\/>|>([^<]*)<\/Rain>)/.exec(block);
    if (!rainMatch) continue;
    const raw = (rainMatch[1] ?? "").trim();
    if (raw === "") continue;
    const mm = Number(raw);
    if (!Number.isFinite(mm) || mm < 0 || mm > 500) {
      throw new Error(`XML rain value is invalid for station ${num}`);
    }
    let at: string;
    try {
      at = xmlWinterTimeToInstant(time);
    } catch {
      throw new Error(`XML timestamp is invalid for station ${num}`);
    }
    stations[Number(num)].push({ at, mm });
  }
  return { stations };
}
