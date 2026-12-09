/** Small display helpers shared by the bean, cupboard, guide and Hall of Fame screens. */

export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "1 drink", "3 drinks". */
export const drinks = (n: number) => (n === 1 ? '1 drink' : `${n} drinks`);

/** Averages and taste values to one decimal ("4.5"), or "–" when there is none. */
export const oneDp = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toFixed(1));

/** Where to buy: a web address (with or without https://) opens in a new tab; anything else is plain text. */
export function buyLink(value: string): { href: string; label: string } | null {
  const v = value.trim();
  if (!/^(https?:\/\/)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(v)) return null;
  const href = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    return { href, label: new URL(href).hostname.replace(/^www\./, '') };
  } catch {
    return null;
  }
}
