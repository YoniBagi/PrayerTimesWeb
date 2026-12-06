/**
 * Hard-coded coordinates for synagogues in Yad Binyamin area.
 * Ported from SynagogueLocations.kt.
 */

const coordinatesByNormalisedName: Record<string, string> = {
  מרכזי: '31.801166,34.822807',
  תורתהחיים: '31.798238,34.820400',
  שעריציון: '31.800334,34.821704',
  קהילתי: '31.796926,34.821508',
  פעמוניזהב: '31.799785,34.821791',
  שירתקטיף: '31.801450,34.822424',
  ותיקים: '31.797079,34.821515',
  ישיבהלצעיריםתורתהחיים: '31.797744,34.820530',
  משפחתגיבלי: '31.793562,34.825174',
  ספריתהרמן: '31.801450,34.822424',
  ישיבתנתיבותאש: '31.794517,34.820958',
  ביתחלקיה: '31.791316,34.809089',
  חסדידב: '31.795556,34.822620',
  לידבןכוכב: '31.798528,34.825005',
  משפחתדהרי: '31.800664,34.819863',
  מבקשיפניךתורתהחיים: '31.797767,34.819690',
  מניןהשביל: '31.796479,34.824293',
  חפץחיים: '31.789837,34.798124',
};

function normalise(name: string): string {
  return name.replace(/[\s\-'"״׳]/g, '');
}

/** Returns a Google Maps URL for a synagogue place name or nav URI. */
export function coordsForPlace(place: string): string | null {
  const key = normalise(place);
  return coordinatesByNormalisedName[key] ?? null;
}
