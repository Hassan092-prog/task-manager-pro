import React, { useEffect, useRef } from 'react';
import { IconX } from './Icons';
import { THEME_COLORS, colorHex, buildPalette } from '../utils/theme';

const MODES = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'Match device' },
];

/**
 * The Appearance dialog: mode, eight colours and a custom colour. Changes apply at once
 * through onChange (see hooks/useTheme.js); there is no save button.
 */
const AppearancePanel = ({ isOpen, onClose, settings, scheme, onChange }) => {
  const closeRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isCustom = !THEME_COLORS.some((c) => c.id === settings.color);
  // Where the colour picker starts before a custom colour is chosen
  const customHex = isCustom ? colorHex(settings.color) : '#e0457b';

  return (
    <div className="modal-backdrop appearance-backdrop" onClick={onClose}>
      <div
        className="modal-card appearance-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="appearance-title"
      >
        <div className="modal-header">
          <h2 id="appearance-title" className="modal-title">Appearance</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="btn-icon-subtle modal-close-btn"
            aria-label="Close appearance"
            title="Close"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="appearance-body">
          <fieldset className="appearance-group">
            <legend className="appearance-label">Mode</legend>
            <div className="appearance-modes">
              {MODES.map((m) => (
                <label key={m.id} className={`appearance-mode ${settings.mode === m.id ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="appearance-mode"
                    value={m.id}
                    checked={settings.mode === m.id}
                    onChange={() => onChange({ mode: m.id })}
                  />
                  {m.label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="appearance-group">
            <legend className="appearance-label">Colour</legend>
            <div className="appearance-swatches">
              {THEME_COLORS.map((c) => {
                // Show the accent as it will look in the current scheme
                const shown = buildPalette(c.id, scheme)['accent-solid'];
                return (
                  <label
                    key={c.id}
                    className={`appearance-swatch ${settings.color === c.id ? 'active' : ''}`}
                    title={c.name}
                  >
                    <input
                      type="radio"
                      name="appearance-color"
                      value={c.id}
                      checked={settings.color === c.id}
                      onChange={() => onChange({ color: c.id })}
                      aria-label={c.name}
                    />
                    <span className="appearance-swatch-dot" style={{ background: shown }} aria-hidden="true" />
                  </label>
                );
              })}

              <label
                className={`appearance-swatch appearance-swatch-custom ${isCustom ? 'active' : ''}`}
                title="Choose your own colour"
              >
                <input
                  type="color"
                  value={customHex}
                  onChange={(e) => onChange({ color: e.target.value })}
                  aria-label="Choose your own colour"
                />
                <span
                  className="appearance-swatch-dot"
                  style={isCustom ? { background: buildPalette(settings.color, scheme)['accent-solid'] } : undefined}
                  aria-hidden="true"
                />
              </label>
            </div>
            <p className="appearance-note">
              {isCustom
                ? 'Your own colour. It may be lightened or darkened a little so text stays easy to read.'
                : THEME_COLORS.find((c) => c.id === settings.color)?.name}
            </p>
          </fieldset>

          <p className="appearance-foot">Saved to your account, so your other devices match.</p>
        </div>
      </div>
    </div>
  );
};

export default AppearancePanel;
