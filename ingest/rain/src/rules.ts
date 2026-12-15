const RAIN_RULES = { ".read": true, ".write": false };

export interface MergedRules {
  next: Record<string, unknown>;
  changed: boolean;
  warning: string | null;
}

/**
 * Add /rain public-read, client-write-denied rules.
 * Does not change any other key. A parent ".write": true cannot be revoked
 * by a child rule, so that case is reported and left untouched.
 */
export function mergeRainRules(current: unknown): MergedRules {
  const document = normalize(current);
  const rules = document.rules;
  if (!rules || typeof rules !== "object" || Array.isArray(rules)) {
    throw new Error("Existing RTDB rules are not an object. Refusing to replace them.");
  }
  const ruleRecord = rules as Record<string, unknown>;
  const preserved = Object.fromEntries(
    Object.entries(ruleRecord).filter(([key]) => key !== "rain"),
  );
  const nextRules = { ...preserved, rain: RAIN_RULES };
  const warning =
    ruleRecord[".write"] === true
      ? "Parent .write is true, so /rain .write false does not block client writes. Other keys were not changed."
      : null;
  const next = { ...document, rules: nextRules };
  const changed = JSON.stringify(ruleRecord.rain ?? null) !== JSON.stringify(RAIN_RULES);
  return { next, changed, warning };
}

function normalize(current: unknown): Record<string, unknown> {
  if (!current || typeof current !== "object" || Array.isArray(current)) {
    throw new Error("Existing RTDB rules are not an object. Refusing to replace them.");
  }
  const record = current as Record<string, unknown>;
  if (record.rules && typeof record.rules === "object") return { ...record };
  return { rules: record };
}
