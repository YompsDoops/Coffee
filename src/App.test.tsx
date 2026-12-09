import { render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { db } from './db/db';

test('renders journal home with log button', () => {
  render(<App />);
  expect(screen.getByRole('link', { name: /log a drink/i })).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'App' })).toBeInTheDocument();
});

test('seeds options and Home on startup', async () => {
  render(<App />);
  await waitFor(async () => expect(await db.places.get('home')).toBeTruthy());
  expect(await db.options.count()).toBeGreaterThan(0);
});
