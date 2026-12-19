import React, { useState, useRef, useEffect } from 'react';
import { ShapeOrWhiteoutElement } from '../types';
import { BORDER_WIDTH_OPTIONS } from '../constants/fontsAndColors';
import { IconCaretDown, IconPalette, IconClone, IconTrash } from './SejdaIcons';
import { ColorPaletteDropdown } from './ColorPaletteDropdown';

interface ShapeFloatingMenuProps {
  element: ShapeOrWhiteoutElement;
  position: { left: number; top: number };
  onUpdate: (patch: Partial<ShapeOrWhiteoutElement>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export const ShapeFloatingMenu: React.FC<ShapeFloatingMenuProps> = ({
  element,
  position,
  onUpdate,
  onDuplicate,
  onDelete,
}) => {
  const [openMenu, setOpenMenu] = useState<'width' | 'border' | 'bg' | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div
      ref={ref}
      id="shape-editable-menu"
      className="contextual-floating-menu shape-editable-menu"
      style={{ left: position.left, top: position.top }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Border width */}
      <div style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className={`ctx-btn ${openMenu === 'width' ? 'active' : ''}`}
          title="Border width"
          onClick={() => setOpenMenu((m) => (m === 'width' ? null : 'width'))}
        >
          <span style={{ fontWeight: 700, fontSize: 15 }}>—</span>
          <IconCaretDown size={9} />
        </button>
        {openMenu === 'width' && (
          <div className="sejda-dropdown-panel" style={{ minWidth: 120 }}>
            {BORDER_WIDTH_OPTIONS.map((w) => (
              <button
                key={w}
                type="button"
                className="sejda-dropdown-option"
                style={{ fontWeight: element.borderWidth === w ? 700 : 400 }}
                onClick={() => {
                  onUpdate({ borderWidth: w });
                  setOpenMenu(null);
                }}
              >
                <span
                  style={{
                    display: 'inline-block',
                    width: 44,
                    height: Math.max(1, w),
                    background: w === 0 ? 'transparent' : '#333',
                    border: w === 0 ? '1px dashed #aaa' : undefined,
                  }}
                />
                <span>{w}px</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Border color */}
      <div style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className={`ctx-btn ${openMenu === 'border' ? 'active' : ''}`}
          title="Border color"
          onClick={() => setOpenMenu((m) => (m === 'border' ? null : 'border'))}
        >
          <span
            style={{
              display: 'inline-block',
              width: 13,
              height: 13,
              border: `2px solid ${element.borderColor === 'transparent' ? '#0282e5' : element.borderColor}`,
              borderRadius: 2,
            }}
          />
          <IconCaretDown size={9} />
        </button>
        {openMenu === 'border' && (
          <ColorPaletteDropdown
            selectedColor={element.borderColor}
            onSelectColor={(c) => {
              onUpdate({ borderColor: c });
              setOpenMenu(null);
            }}
          />
        )}
      </div>

      {/* Background color */}
      <div style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className={`ctx-btn ${openMenu === 'bg' ? 'active' : ''}`}
          title="Background color"
          onClick={() => setOpenMenu((m) => (m === 'bg' ? null : 'bg'))}
        >
          <IconPalette size={15} />
          <IconCaretDown size={9} />
        </button>
        {openMenu === 'bg' && (
          <ColorPaletteDropdown
            selectedColor={element.backgroundColor}
            onSelectColor={(c) => {
              onUpdate({ backgroundColor: c });
              setOpenMenu(null);
            }}
          />
        )}
      </div>

      {/* Duplicate */}
      <button type="button" className="ctx-btn" title="Duplicate" onClick={onDuplicate}>
        <IconClone size={14} />
      </button>

      {/* Delete */}
      <button type="button" className="ctx-btn" title="Delete" onClick={onDelete}>
        <IconTrash size={14} />
      </button>
    </div>
  );
};
