import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GeneratedPrint } from './GeneratedPrint';

const markup = (seed: string, name = 'Geometry') => render(<GeneratedPrint seed={seed} name={name} />).container.innerHTML;

describe('GeneratedPrint', () => {
  it('GeneratedPrint: same seed renders identical markup', () => {
    const a = markup('bean-123');
    const b = markup('bean-123');
    expect(a).toContain('<svg');
    expect(a).toBe(b);
  });

  it('different seeds give different prints', () => {
    const prints = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((s) => markup(`bean-${s}`)));
    expect(prints.size).toBeGreaterThan(4);
  });

  it('uses every style and at least 8 palettes across many seeds', () => {
    const styles = new Set<string>();
    const palettes = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const svg = render(<GeneratedPrint seed={`seed-${i}`} name="x" />).container.querySelector('svg')!;
      styles.add(svg.getAttribute('data-style')!);
      palettes.add(svg.getAttribute('data-palette')!);
    }
    expect(styles).toEqual(new Set(['arch', 'sun', 'waves', 'stripes', 'dots']));
    expect(palettes.size).toBeGreaterThanOrEqual(8);
  });
});
