import { describe, expect, it } from 'vitest';
import type { Bean } from '../db/schema';
import type { SliderAvg } from '../profile/profile';
import { DRINK_GUIDE, findGuideDrink, suggestDrink } from './drinkGuide';
import { guideTitle, suitsSummary, whySuits } from './guideText';

const noAvg: SliderAvg = { acidity: null, sweetness: null, body: null, bitterness: null };
const bean = (o: Partial<Bean>): Bean => ({
  id: 'b1', createdAt: 1, updatedAt: 1, deletedAt: null, roasterId: 'r', name: 'Geometry', origin: '',
  process: 'washed', roastLevel: 'medium', roasterNotes: '', photoIds: [], wouldRebuy: false, onHand: true, ...o,
});
const guide = (name: string) => findGuideDrink(name)!;

describe('guideTitle', () => {
  it('capitalises the first letter only', () => {
    expect(guideTitle('cuban cortadito')).toBe('Cuban cortadito');
    expect(guideTitle('café con leche')).toBe('Café con leche');
  });
});

describe('suitsSummary', () => {
  it('names the roast range, process and leanings', () => {
    expect(suitsSummary(guide('espresso tonic'))).toBe('Light to medium-light roasts · natural, anaerobic or honey · high acidity');
    expect(suitsSummary(guide('espresso'))).toBe('Any roast · high sweetness');
    expect(suitsSummary(guide('ristretto'))).toBe('Medium-light to medium-dark roasts · washed or honey · high body, low bitterness');
  });
});

describe('whySuits', () => {
  it('mentions matched notes, met leanings, roast and process', () => {
    const b = bean({ roasterNotes: 'Milk chocolate, caramel, red apple' });
    expect(whySuits(guide('cuban cortadito'), { bean: b, myAvg: { ...noAvg, body: 7.2 }, triedTypes: [] })).toBe(
      'Its chocolate and caramel notes and body (7.2) suit this drink. It’s a washed medium roast, the kind this drink is made for.',
    );
  });

  it('only mentions signals that matched', () => {
    const b = bean({ process: 'other', roastLevel: 'unknown' });
    expect(whySuits(guide('latte'), { bean: b, myAvg: { ...noAvg, bitterness: 3, sweetness: 9 }, triedTypes: [] }))
      .toBe('Its low bitterness (3.0) suits this drink.');
    const anaerobic = bean({ process: 'anaerobic', roastLevel: 'unknown' });
    expect(whySuits(guide('espresso tonic'), { bean: anaerobic, myAvg: noAvg, triedTypes: [] }))
      .toBe('It’s an anaerobic coffee, the kind this drink is made for.');
  });

  it('says it is untried when nothing matched', () => {
    const b = bean({ roastLevel: 'dark', process: 'washed', roasterNotes: 'smoky' });
    expect(whySuits(guide('espresso tonic'), { bean: b, myAvg: noAvg, triedTypes: [] }))
      .toBe('It’s a drink you haven’t tried with Geometry yet.');
    expect(whySuits(guide('espresso tonic'), { bean: b, myAvg: noAvg, triedTypes: ['Espresso tonic'] }))
      .toBe('Nothing on the bag points to it, but it’s yours to try.');
  });

  it('agrees with what suggestDrink scored', () => {
    const b = bean({ roastLevel: 'light', process: 'natural', roasterNotes: 'blueberry, jasmine' });
    const pick = suggestDrink({ bean: b, myAvg: { ...noAvg, acidity: 8 }, triedTypes: ['espresso'] });
    expect(DRINK_GUIDE).toContain(pick);
    expect(whySuits(pick, { bean: b, myAvg: { ...noAvg, acidity: 8 }, triedTypes: ['espresso'] }))
      .toMatch(/^Its (berry and jasmine|jasmine and berry) notes and acidity \(8\.0\) suit this drink\. It’s a natural light roast/);
  });
});
