import type { Bean, Process, RoastLevel } from '../db/schema';
import type { SliderAvg } from '../profile/profile';
import { suitSignals, type GuideDrink } from './drinkGuide';

/** Guide names are stored lower case ("cuban cortadito"); titles capitalise the first letter. */
export const guideTitle = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

const ROASTS: RoastLevel[] = ['light', 'medium-light', 'medium', 'medium-dark', 'dark'];
const PROCESSES: Process[] = ['washed', 'natural', 'honey', 'anaerobic'];
const PROCESS_WORD: Partial<Record<Process, string>> = { honey: 'honey-processed' };

/** "a, b and c" (or "a, b or c"). */
function list(items: string[], last = 'and'): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${last} ${items[items.length - 1]}`;
}
const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

/** The kind of bean a guide drink suits, e.g. "Light to medium-light roasts · washed or honey · high acidity". */
export function suitsSummary(d: GuideDrink): string {
  const idx = d.suits.roast.map((r) => ROASTS.indexOf(r)).filter((i) => i >= 0).sort((a, b) => a - b);
  const contiguous = idx.every((v, k) => k === 0 || v === idx[k - 1] + 1);
  const roast = idx.length === ROASTS.length ? 'Any roast'
    : idx.length === 1 ? `${guideTitle(ROASTS[idx[0]])} roasts`
    : contiguous ? `${guideTitle(ROASTS[idx[0]])} to ${ROASTS[idx[idx.length - 1]]} roasts`
    : `${guideTitle(list(idx.map((i) => ROASTS[i]), 'or'))} roasts`;
  const process = PROCESSES.every((p) => d.suits.process.includes(p)) ? null : list(d.suits.process, 'or');
  const leaning = Object.entries(d.suits.leaning).map(([k, dir]) => `${dir} ${k}`).join(', ');
  return [roast, process, leaning].filter(Boolean).join(' · ');
}

/**
 * One or two plain sentences on why `d` suits this bean, built only from the signals that matched
 * (the ones suggestDrink scores): flavour words in the roaster's notes, the owner's taste averages that
 * meet the drink's leanings, and the roast and process. With none, it says so honestly.
 */
export function whySuits(d: GuideDrink, input: { bean: Bean; myAvg: SliderAvg; triedTypes: string[] }): string {
  const { bean } = input;
  const s = suitSignals(d, input);
  const words = [...new Set(s.families.flatMap((f) => f.words.map((w) => w.toLowerCase())))];
  const subjects = [
    ...(words.length ? [`${list(words)} notes`] : []),
    ...s.leanings.map((l) => `${l.dir === 'low' ? 'low ' : ''}${l.key} (${l.value.toFixed(1)})`),
  ];
  const sentences: string[] = [];
  if (subjects.length) {
    const plural = subjects.length > 1 || words.length > 0;
    sentences.push(`Its ${list(subjects)} ${plural ? 'suit' : 'suits'} this drink.`);
  }
  if (s.roast || s.process) {
    const process = s.process ? PROCESS_WORD[bean.process] ?? bean.process : '';
    const kind = [process, s.roast ? `${bean.roastLevel} roast` : 'coffee'].filter(Boolean).join(' ');
    sentences.push(`It’s ${article(kind)} ${kind}, the kind this drink is made for.`);
  }
  if (sentences.length) return sentences.join(' ');
  const tried = input.triedTypes.some((t) => t.trim().toLowerCase() === d.name);
  return tried
    ? 'Nothing on the bag points to it, but it’s yours to try.'
    : `It’s a drink you haven’t tried with ${bean.name} yet.`;
}
