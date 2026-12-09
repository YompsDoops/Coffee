import { render, screen } from '@testing-library/react';
import App from './App';

test('renders journal home with log button', () => {
  render(<App />);
  expect(screen.getByRole('link', { name: /log a drink/i })).toBeInTheDocument();
});
