/**
 * Navigation link utilities.
 * On Android the app uses geo: URIs; on the web we convert to Google Maps links.
 */

import { coordsForPlace } from './synagogueLocations';

/**
 * Returns a Google Maps URL for a place.
 *
 * Priority:
 * 1. navFromDb — if it's a valid geo: URI, extract coords and build a Maps link.
 * 2. Hard-coded coordinate lookup by place name.
 * 3. Text search fallback using the place name + "יד בנימין".
 */
export function navigationUri(place: string, navFromDb?: string): string {
  // Try to parse a geo: URI from the database
  if (navFromDb && navFromDb.startsWith('geo:')) {
    const match = navFromDb.match(/q=([0-9.\-]+,[0-9.\-]+)/);
    if (match) {
      return `https://www.google.com/maps/search/?api=1&query=${match[1]}`;
    }
  }

  const coords = coordsForPlace(place);
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${coords}`;
  }

  const query = encodeURIComponent(`${place.trim()}, יד בנימין`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/** Returns a Waze deep-link URL given lat,lng coordinates or a search string. */
export function wazeUri(place: string, navFromDb?: string): string {
  if (navFromDb && navFromDb.startsWith('geo:')) {
    const match = navFromDb.match(/q=([0-9.\-]+),([0-9.\-]+)/);
    if (match) {
      return `https://waze.com/ul?ll=${match[1]},${match[2]}&navigate=yes`;
    }
  }
  const coords = coordsForPlace(place);
  if (coords) {
    const [lat, lng] = coords.split(',');
    return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
  }
  return `https://waze.com/ul?q=${encodeURIComponent(`${place.trim()}, יד בנימין`)}`;
}
