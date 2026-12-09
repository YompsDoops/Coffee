import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { BottomNav } from './BottomNav';

describe('BottomNav', () => {
  it('BottomNav: has the five destinations', () => {
    render(<MemoryRouter initialEntries={['/cupboard']}><BottomNav /></MemoryRouter>);
    const nav = screen.getByRole('navigation', { name: 'App' });
    const links = [...nav.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['Journal', '/'], ['Cupboard', '/cupboard'], ['Hall of Fame', '/fame'], ['Profile', '/profile'], ['Settings', '/settings'],
    ]);
    expect(screen.getByRole('link', { name: 'Cupboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Journal' })).not.toHaveAttribute('aria-current');
  });

  it('BottomNav: on a bean page, keeps the tab it was opened from lit', () => {
    render(<MemoryRouter initialEntries={[{ pathname: '/beans/b1', state: { tab: '/fame' } }]}><BottomNav /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Hall of Fame' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Journal' })).not.toHaveAttribute('aria-current');
  });
});
