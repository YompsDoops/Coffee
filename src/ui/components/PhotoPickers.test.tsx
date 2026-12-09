import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AddPhoto } from './AddPhoto';
import { PhotoInput } from './PhotoInput';

// R19: no `capture`, so Android offers the camera OR the gallery.
describe('photo pickers', () => {
  it('AddPhoto does not force the camera', () => {
    const { container } = render(<AddPhoto label="Add a photo" onFile={() => undefined} />);
    const input = container.querySelector('input[type=file]')!;
    expect(input).toHaveAttribute('accept', 'image/*');
    expect(input).not.toHaveAttribute('capture');
  });

  it('PhotoInput does not force the camera', () => {
    const { container } = render(
      <PhotoInput label="Bag photo" alt="bag" removeLabel="Remove" value={null} onChange={() => undefined} />,
    );
    const input = container.querySelector('input[type=file]')!;
    expect(input).toHaveAttribute('accept', 'image/*');
    expect(input).not.toHaveAttribute('capture');
  });
});
