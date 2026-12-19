import React, { useState } from 'react';
import { COLOR_PALETTE_COLUMNS } from '../constants/fontsAndColors';

interface ColorPaletteDropdownProps {
  selectedColor: string;
  onSelectColor: (color: string) => void;
  allowTransparent?: boolean;
  onPickFromPage?: () => void;
}

export const ColorPaletteDropdown: React.FC<ColorPaletteDropdownProps> = ({
  selectedColor,
  onSelectColor,
  allowTransparent = true,
  onPickFromPage,
}) => {
  const [recentColors, setRecentColors] = useState<string[]>(Array(8).fill('#FFFFFF'));
  const [hexPromptOpen, setHexPromptOpen] = useState(false);
  const [hexInput, setHexInput] = useState(selectedColor.startsWith('#') ? selectedColor : '#000000');

  const choose = (color: string) => {
    onSelectColor(color);
    if (color !== 'transparent') {
      setRecentColors((prev) => [color, ...prev.filter((c) => c !== color)].slice(0, 8));
    }
  };

  return (
    <div
      className="color-palette-dropdown"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="color-palette-grid">
        {COLOR_PALETTE_COLUMNS.map((col, cIdx) => (
          <div key={cIdx} className="color-palette-col">
            {col.map((hex) => {
              if (hex === 'transparent' && !allowTransparent) {
                return (
                  <button
                    key="trans"
                    type="button"
                    className="color-swatch-cell color-swatch-transparent"
                    title="Transparent"
                    onClick={() => choose('transparent')}
                  />
                );
              }
              return (
                <button
                  key={hex}
                  type="button"
                  className={`color-swatch-cell ${hex === 'transparent' ? 'color-swatch-transparent' : ''}`}
                  style={hex === 'transparent' ? undefined : { backgroundColor: hex }}
                  title={hex}
                  onClick={() => choose(hex)}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div className="color-palette-footer">
        <button
          type="button"
          className="color-footer-icon-btn"
          title="Choose color by hex code"
          onClick={() => setHexPromptOpen((v) => !v)}
        >
          &lt;/&gt;
        </button>
        <button
          type="button"
          className="color-footer-icon-btn"
          title="Select color from document"
          onClick={() => onPickFromPage?.()}
        >
          ⌖
        </button>
        {recentColors.map((rc, idx) => (
          <button
            key={idx}
            type="button"
            className="color-swatch-cell"
            style={{ width: 15, height: 15, backgroundColor: rc }}
            title={rc}
            onClick={() => choose(rc)}
          />
        ))}
      </div>

      {hexPromptOpen && (
        <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
          <input
            type="text"
            value={hexInput}
            onChange={(e) => setHexInput(e.target.value)}
            placeholder="#000000"
            style={{
              flex: 1,
              width: 90,
              fontSize: 12,
              padding: '3px 6px',
              border: '1px solid #ccc',
              borderRadius: 3,
            }}
          />
          <button
            type="button"
            className="btn-sejda-green"
            style={{ padding: '2px 8px', fontSize: 12 }}
            onClick={() => {
              const val = hexInput.trim().startsWith('#') ? hexInput.trim() : `#${hexInput.trim()}`;
              if (/^#[0-9a-fA-F]{3,6}$/.test(val)) {
                choose(val);
                setHexPromptOpen(false);
              }
            }}
          >
            Ok
          </button>
        </div>
      )}
    </div>
  );
};
