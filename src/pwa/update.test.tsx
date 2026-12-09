import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppUpdateContext, UpdateToast } from './update';

describe('UpdateToast', () => {
  it('is hidden until an update is waiting', () => {
    render(<UpdateToast />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says so and applies the update on Reload', () => {
    const apply = vi.fn();
    render(
      <AppUpdateContext.Provider value={{ waiting: true, apply }}>
        <UpdateToast />
      </AppUpdateContext.Provider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('New version available — Reload');
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(apply).toHaveBeenCalledOnce();
  });
});
