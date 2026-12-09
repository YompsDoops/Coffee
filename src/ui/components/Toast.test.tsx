import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toast, type ToastMessage } from './Toast';

function Harness({ undo }: { undo?: () => void }) {
  const [t, setT] = useState<ToastMessage | null>({ id: 1, text: 'Geometry finished', undo });
  return <Toast toast={t} onDone={() => setT(null)} />;
}

afterEach(() => vi.useRealTimers());

describe('Toast', () => {
  it('shows the message, then clears itself', () => {
    vi.useFakeTimers();
    render(<Harness />);
    expect(screen.getByRole('status')).toHaveTextContent('Geometry finished');
    act(() => { vi.advanceTimersByTime(3300); });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('undo runs once and closes', () => {
    const undo = vi.fn();
    render(<Harness undo={undo} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
