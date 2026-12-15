export const PROJECT_USER_AGENT =
  "SorekCommunity-RainIngest/1.0 (+https://github.com/YoniBagi/PrayerTimesWeb)";

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const REQUEST_TIMEOUT_MS = 90_000;
export const SLOW_REQUEST_MS = 20_000;
export const MAX_RETRIES = 2;

export const IMS_JSON_HEADERS: Record<string, string> = {
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7",
  Referer: "https://ims.gov.il/he/AccumulatedRain",
};

export const IMS_XML_HEADERS: Record<string, string> = {
  Accept: "application/xml, text/xml, */*;q=0.8",
  "Accept-Language": "he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7",
  Referer: "https://ims.gov.il/he/CurrentDataXML",
};

export const JSON_HEADERS: Record<string, string> = {
  Accept: "application/json",
};

export interface TransportRequest {
  url: string;
  headers: Record<string, string>;
  timeoutMs: number;
}

export interface TransportResponse {
  status: number;
  body: string;
  durationMs: number;
}

export type Transport = (request: TransportRequest) => Promise<TransportResponse>;

export interface HttpGetResult extends TransportResponse {
  userAgent: string;
}

export const fetchTransport: Transport = async (request) => {
  const started = Date.now();
  const response = await fetch(request.url, {
    method: "GET",
    headers: request.headers,
    redirect: "follow",
    signal: AbortSignal.timeout(request.timeoutMs),
  });
  const body = await response.text();
  return { status: response.status, body, durationMs: Date.now() - started };
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface HttpPolicyOptions {
  transport?: Transport;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  slowMs?: number;
  maxRetries?: number;
}

/**
 * Try the project User-Agent first. Fall back to a browser User-Agent when
 * that attempt fails or is slower than `slowMs`. At most `maxRetries` extra
 * attempts, with exponential backoff.
 */
export async function getWithPolicy(
  url: string,
  headers: Record<string, string>,
  options: HttpPolicyOptions = {},
): Promise<HttpGetResult> {
  const transport = options.transport ?? fetchTransport;
  const sleep = options.sleep ?? defaultSleep;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const slowMs = options.slowMs ?? SLOW_REQUEST_MS;
  const maxRetries = options.maxRetries ?? MAX_RETRIES;
  let preferBrowser = false;
  let slowSuccess: HttpGetResult | null = null;
  let lastError = "request failed";

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const userAgent = preferBrowser ? BROWSER_USER_AGENT : PROJECT_USER_AGENT;
    try {
      const response = await transport({
        url,
        timeoutMs,
        headers: { ...headers, "User-Agent": userAgent },
      });
      const result: HttpGetResult = { ...response, userAgent };
      if (response.status >= 200 && response.status < 300) {
        if (response.durationMs <= slowMs || preferBrowser) {
          logFetch(url, result);
          return result;
        }
        slowSuccess = result;
        preferBrowser = true;
      } else {
        lastError = `HTTP ${response.status}`;
        preferBrowser = true;
      }
    } catch {
      lastError = preferBrowser ? "browser request failed" : "project request failed";
      preferBrowser = true;
    }
    if (attempt < maxRetries) await sleep(2000 * 2 ** attempt);
  }

  if (slowSuccess) {
    logFetch(url, slowSuccess);
    return slowSuccess;
  }
  throw new Error(lastError);
}

function logFetch(url: string, result: HttpGetResult): void {
  let path = url;
  try {
    const parsed = new URL(url);
    path = `${parsed.host}${parsed.pathname}`;
  } catch {
    path = "request";
  }
  const agent = result.userAgent === PROJECT_USER_AGENT ? "project" : "browser";
  console.log(`fetched ${result.status} ${Math.round(result.durationMs)}ms ${agent} ${path}`);
}
