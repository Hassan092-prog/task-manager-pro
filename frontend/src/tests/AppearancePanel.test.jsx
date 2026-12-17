import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AppearancePanel from '../components/AppearancePanel';

const setup = (settings = { mode: 'system', color: 'blue' }) => {
  const onChange = vi.fn();
  const onClose = vi.fn();
  render(
    <AppearancePanel isOpen onClose={onClose} settings={settings} scheme="light" onChange={onChange} />
  );
  return { onChange, onClose };
};

describe('AppearancePanel', () => {
  it('renders nothing when closed', () => {
    const { container } = render(
      <AppearancePanel isOpen={false} onClose={vi.fn()} settings={{ mode: 'light', color: 'blue' }} scheme="light" onChange={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the current mode and colour as chosen', () => {
    setup({ mode: 'dark', color: 'teal' });
    expect(screen.getByRole('dialog', { name: 'Appearance' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Teal' })).toBeChecked();
  });

  it('changes mode and colour', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Match device' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(onChange).toHaveBeenCalledWith({ mode: 'light' });
    fireEvent.click(screen.getByRole('radio', { name: 'Rose' }));
    expect(onChange).toHaveBeenCalledWith({ color: 'rose' });
  });

  it('takes a custom colour from the colour picker', () => {
    const { onChange } = setup();
    fireEvent.input(screen.getByLabelText('Choose your own colour'), { target: { value: '#123456' } });
    expect(onChange).toHaveBeenCalledWith({ color: '#123456' });
  });

  it('marks a custom colour as chosen', () => {
    setup({ mode: 'light', color: '#123456' });
    expect(screen.getByText(/Your own colour/)).toBeInTheDocument();
    THEME_NAMES.forEach((name) => expect(screen.getByRole('radio', { name })).not.toBeChecked());
  });

  it('closes on Escape and on the close button', () => {
    const { onClose } = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close appearance' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

const THEME_NAMES = ['Blue', 'Teal', 'Green', 'Amber', 'Rose', 'Purple', 'Slate', 'Brown'];
