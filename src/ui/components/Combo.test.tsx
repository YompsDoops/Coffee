import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Combo } from './Combo';

const options = [{ id: 'h', label: 'Home' }, { id: 'f', label: 'Little Fern' }];

describe('Combo', () => {
  it('filters, offers to add new text, and lists actions last', () => {
    render(<Combo label="Place" options={options} onSelect={vi.fn()} onCreate={vi.fn()} actions={[{ id: 'x', label: 'Unknown' }]} />);
    const box = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.change(box, { target: { value: 'fern' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Little Fern', '+ Add “fern”', 'Unknown']);
    fireEvent.change(box, { target: { value: 'little fern' } });
    expect(screen.queryByRole('option', { name: /Add/ })).toBeNull(); // exact match: nothing to add
  });

  it('arrow keys and Enter pick; Enter with new text creates; Escape cancels', () => {
    const onSelect = vi.fn();
    const onCreate = vi.fn();
    const onCancel = vi.fn();
    render(<Combo label="Place" options={options} onSelect={onSelect} onCreate={onCreate} onCancel={onCancel} />);
    const box = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: 'Little Fern' }).id);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(options[1]);
    fireEvent.change(box, { target: { value: 'Onyx Coffee Lab ' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onCreate).toHaveBeenCalledWith('Onyx Coffee Lab');
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalled();
  });

  it('focus mode lists suggestions only while typing and fills the box on pick', () => {
    const onQuery = vi.fn();
    render(<Combo label="Roaster" list="focus" options={[{ id: 'o', label: 'Onyx Coffee Lab' }]} onSelect={vi.fn()} onQueryChange={onQuery} />);
    const box = screen.getByRole('combobox', { name: 'Roaster' });
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'on' } });
    fireEvent.click(screen.getByRole('option', { name: 'Onyx Coffee Lab' }));
    expect(box).toHaveValue('Onyx Coffee Lab');
    expect(onQuery).toHaveBeenLastCalledWith('Onyx Coffee Lab');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
