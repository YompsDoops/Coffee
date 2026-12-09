import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Stars } from './Stars';

describe('Stars', () => {
  it('Stars: renders 4.5 as four full and one half', () => {
    const { container } = render(<Stars value={4.5} />);
    const fills = [...container.querySelectorAll('[data-fill]')].map((el) => el.getAttribute('data-fill'));
    expect(fills).toEqual(['full', 'full', 'full', 'full', 'half']);
    expect(screen.getByRole('img', { name: '4.5 stars' })).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull(); // read-only without onChange
  });

  it('renders 3 as three full and two empty', () => {
    const { container } = render(<Stars value={3} />);
    const fills = [...container.querySelectorAll('[data-fill]')].map((el) => el.getAttribute('data-fill'));
    expect(fills).toEqual(['full', 'full', 'full', 'empty', 'empty']);
  });

  it('Stars: tapping 4th star left half sets 3.5', () => {
    const onChange = vi.fn();
    const { container } = render(<Stars value={2} onChange={onChange} size="lg" />);
    const fourth = container.querySelectorAll('.stars__star')[3] as HTMLElement;
    fireEvent.click(within(fourth).getByRole('radio', { name: '3.5 stars' }));
    expect(onChange).toHaveBeenCalledWith(3.5);
    fireEvent.click(within(fourth).getByRole('radio', { name: '4 stars' }));
    expect(onChange).toHaveBeenLastCalledWith(4);
  });

  it('interactive stars are a radio group with the current value checked and arrow keys', () => {
    const onChange = vi.fn();
    render(<Stars value={3} onChange={onChange} />);
    expect(screen.getByRole('radiogroup', { name: 'Rating' })).toBeInTheDocument();
    const checked = screen.getByRole('radio', { name: '3 stars' });
    expect(checked).toBeChecked();
    expect(checked).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: '2.5 stars' })).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(checked, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith(3.5);
    fireEvent.keyDown(checked, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith(2.5);
  });
});
