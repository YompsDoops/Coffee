import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RadarChart } from './RadarChart';

const v = (acidity: number | null, sweetness: number | null, body: number | null, bitterness: number | null) =>
  ({ acidity, sweetness, body, bitterness });

describe('RadarChart', () => {
  it('has a title and a text table of the values', () => {
    render(<RadarChart series={[{ label: 'This drink', values: v(6, 8, 5, null), tone: 'primary' }]} />);
    expect(screen.getByRole('img', { name: /taste shape/i })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /taste/i });
    expect(within(table).getByRole('row', { name: /acidity/i })).toHaveTextContent('6');
    expect(within(table).getByRole('row', { name: /bitterness/i })).toHaveTextContent('–');
  });

  it('primary draws gradient wedges, outline and a dot per set axis; null axes draw at 0', () => {
    const { container } = render(
      <RadarChart size={176} series={[{ label: 'Now', values: v(10, null, 5, 2), tone: 'primary' }]} />,
    );
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('width', '176');
    expect(container.querySelectorAll('[data-part="wedge"]')).toHaveLength(4);
    expect(container.querySelectorAll('[data-part="dot"]')).toHaveLength(3);
    const outline = container.querySelector('[data-part="outline"]')!;
    const pts = outline.getAttribute('points')!.split(' ');
    // acidity 10 sits on the outer ring at the top; sweetness null sits at the centre
    expect(pts[0]).toBe('62.0,12.0');
    expect(pts[1]).toBe('62.0,62.0');
  });

  it('muted series is a dashed outline with no fill or dots', () => {
    const { container } = render(
      <RadarChart
        series={[
          { label: 'Everything', values: v(5, 5, 5, 5), tone: 'muted' },
          { label: 'Your 4★+ drinks', values: v(7, 8, 6, 3), tone: 'primary' },
        ]}
      />,
    );
    const outlines = container.querySelectorAll('[data-part="outline"]');
    expect(outlines).toHaveLength(2);
    expect(outlines[0]).toHaveAttribute('stroke-dasharray', '4 4');
    expect(container.querySelectorAll('[data-part="wedge"]')).toHaveLength(4);
    expect(container.querySelectorAll('[data-part="dot"]')).toHaveLength(4);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toContain('Everything');
  });

  it('two charts on a page use distinct gradient ids', () => {
    const { container } = render(
      <>
        <RadarChart series={[{ label: 'a', values: v(1, 2, 3, 4), tone: 'primary' }]} />
        <RadarChart series={[{ label: 'b', values: v(1, 2, 3, 4), tone: 'primary' }]} />
      </>,
    );
    const ids = [...container.querySelectorAll('linearGradient')].map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
