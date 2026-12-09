import type { CSSProperties } from 'react';
import type { OptionRecord } from '../../db/schema';
import { FLAVOURS } from '../../db/seeds';

/** Flavour family (an option's `parent`) → its colour token. */
const FAMILY_COLOUR: Record<string, string> = {
  fruity: 'var(--fl-fruity)',
  floral: 'var(--fl-floral)',
  sweet: 'var(--fl-sweet)',
  'nutty/cocoa': 'var(--fl-nutty)',
  spices: 'var(--fl-spices)',
  roasted: 'var(--fl-roasted)',
  'green/vegetal': 'var(--fl-green)',
  'sour/fermented': 'var(--fl-sour)',
  other: 'var(--fl-other)',
};

const SEED_PARENTS = new Map(Object.entries(FLAVOURS).flatMap(([parent, tags]) => tags.map((t) => [t, parent] as const)));

/** Tag value → family, from the options table (covers the owner's own tags), falling back to the seed list. */
export function flavourParents(options: OptionRecord[] | undefined): Map<string, string> {
  const map = new Map(SEED_PARENTS);
  for (const o of options ?? []) {
    if (o.kind === 'flavourTag' && o.deletedAt === null && o.parent) map.set(o.value, o.parent);
  }
  return map;
}

/** A flavour family's colour (unknown families use "other"). */
export const familyColour = (parent?: string) => (parent && FAMILY_COLOUR[parent]) || FAMILY_COLOUR.other;

/** A flavour tag tinted by its family (tokens.css: background colour 22%, text colour 45% + white). */
export function FlavourTag({ tag, parent }: { tag: string; parent?: string }) {
  const colour = familyColour(parent);
  return (
    <span className="tag" style={{ '--c': colour } as CSSProperties}>
      {tag}
    </span>
  );
}
