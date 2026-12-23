import React, { useState, useRef, useEffect } from 'react';
import { FontOption, TextAlign, TextOverlayElement } from '../types';
import { BUILTIN_FONTS, FONT_SIZE_PRESETS } from '../constants/fontsAndColors';
import { loadGoogleFont } from '../utils/assets';
import {
  IconBold,
  IconItalic,
  IconAlignLeft,
  IconAlignRight,
  IconAlignJustify,
  IconCaretDown,
  IconTextHeight,
  IconFontCase,
  IconPalette,
  IconLink,
  IconMove,
  IconClone,
  IconTrash,
} from './SejdaIcons';
import { ColorPaletteDropdown } from './ColorPaletteDropdown';

interface TextFloatingMenuProps {
  element: TextOverlayElement;
  position: { left: number; top: number };
  documentFonts: FontOption[];
  customAddedFonts: FontOption[];
  onUpdate: (patch: Partial<TextOverlayElement>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onConvertToLink: () => void;
  onOpenMoreFonts: () => void;
  onStartMove: (e: React.MouseEvent) => void;
  onStartEyedropper: () => void;
}

export const TextFloatingMenu: React.FC<TextFloatingMenuProps> = ({
  element,
  position,
  documentFonts,
  customAddedFonts,
  onUpdate,
  onDuplicate,
  onDelete,
  onConvertToLink,
  onOpenMoreFonts,
  onStartMove,
  onStartEyedropper,
}) => {
  const [openMenu, setOpenMenu] = useState<'align' | 'size' | 'font' | 'color' | null>(null);
  const [sizeDraft, setSizeDraft] = useState(String(Math.round(element.fontSizePt)));
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSizeDraft(String(Math.round(element.fontSizePt)));
  }, [element.fontSizePt, element.id]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const allFonts: FontOption[] = [
    ...customAddedFonts,
    ...BUILTIN_FONTS,
    ...documentFonts.filter(
      (df) => !BUILTIN_FONTS.some((bf) => bf.label.toLowerCase() === df.label.toLowerCase())
    ),
  ];

  const handleSelectFont = (font: FontOption) => {
    if (font.googleFamily) {
      loadGoogleFont(font.googleFamily);
    }
    onUpdate({
      fontFamilyLabel: font.label,
      fontCss: font.css,
      scaleX: undefined,
    });
    setOpenMenu(null);
  };

  const applyFontSize = (sz: number) => {
    if (!Number.isFinite(sz) || sz < 4 || sz > 240) return;
    onUpdate({ fontSizePt: sz, heightPt: Math.max(sz * 1.35, element.heightPt) });
    setSizeDraft(String(sz));
  };

  return (
    <div
      ref={menuRef}
      className="contextual-floating-menu text-editable-menu"
      style={{ left: position.left, top: position.top }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Bold */}
      <button
        type="button"
        className={`ctx-btn ${element.bold ? 'active' : ''}`}
        title="Bold"
        onClick={() => {
          const cleanCss = element.fontCss.replace(/^'g_[^']+',\s*/, '');
          onUpdate({ bold: !element.bold, fontCss: cleanCss });
        }}
      >
        <IconBold size={18} />
      </button>

      {/* Italic */}
      <button
        type="button"
        className={`ctx-btn ${element.italic ? 'active' : ''}`}
        title="Italic"
        onClick={() => {
          const cleanCss = element.fontCss.replace(/^'g_[^']+',\s*/, '');
          onUpdate({ italic: !element.italic, fontCss: cleanCss });
        }}
      >
        <IconItalic size={18} />
      </button>

      {/* Text Alignment */}
      <div style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className={`ctx-btn ${openMenu === 'align' ? 'active' : ''}`}
          title="Text alignment"
          onClick={() => setOpenMenu((m) => (m === 'align' ? null : 'align'))}
        >
          {element.align === 'right' ? (
            <IconAlignRight size={18} />
          ) : element.align === 'justify' ? (
            <IconAlignJustify size={18} />
          ) : (
            <IconAlignLeft size={18} />
          )}
          <IconCaretDown size={11} />
        </button>

        {openMenu === 'align' && (
          <div className="sejda-dropdown-panel" style={{ minWidth: 130 }}>
            {(
              [
                { key: 'left', label: 'Left', icon: <IconAlignLeft size={14} /> },
                { key: 'right', label: 'Right', icon: <IconAlignRight size={14} /> },
                { key: 'justify', label: 'Justify', icon: <IconAlignJustify size={14} /> },
              ] as Array<{ key: TextAlign; label: string; icon: React.ReactNode }>
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                className="sejda-dropdown-option"
                style={{
                  background: element.align === opt.key ? '#e6f3fd' : undefined,
                  color: element.align === opt.key ? '#0282e5' : undefined,
                }}
                onClick={() => {
                  onUpdate({ align: opt.key });
                  setOpenMenu(null);
                }}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Font Size */}
      <div style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className={`ctx-btn ${openMenu === 'size' ? 'active' : ''}`}
          title="Font size"
          onClick={() => setOpenMenu((m) => (m === 'size' ? null : 'size'))}
        >
          <IconTextHeight size={19} />
          <IconCaretDown size={11} />
        </button>

        {openMenu === 'size' && (
          <div className="font-size-dropdown">
            <input
              type="number"
              className="font-size-input"
              value={sizeDraft}
              min={4}
              max={240}
              onChange={(e) => {
                setSizeDraft(e.target.value);
                const val = parseFloat(e.target.value);
                if (Number.isFinite(val) && val >= 4) {
                  onUpdate({ fontSizePt: val });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  applyFontSize(parseFloat(sizeDraft));
                  setOpenMenu(null);
                }
              }}
            />
            {FONT_SIZE_PRESETS.map((sz) => (
              <button
                key={sz}
                type="button"
                className={`font-size-option ${Math.round(element.fontSizePt) === sz ? 'active' : ''}`}
                onClick={() => {
                  applyFontSize(sz);
                  setOpenMenu(null);
                }}
              >
                {sz}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Font Family */}
      <div style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className={`ctx-btn ${openMenu === 'font' ? 'active' : ''}`}
          title={`Font family (${element.fontFamilyLabel})`}
          onClick={() => setOpenMenu((m) => (m === 'font' ? null : 'font'))}
        >
          <IconFontCase size={20} />
          <IconCaretDown size={11} />
        </button>

        {openMenu === 'font' && (
          <div className="font-family-dropdown">
            <button
              type="button"
              className="font-family-more-btn"
              onClick={() => {
                setOpenMenu(null);
                onOpenMoreFonts();
              }}
            >
              <span style={{ fontWeight: 700, fontSize: 15 }}>A+</span>
              <span>More fonts...</span>
            </button>
            {allFonts.map((f, idx) => {
              const isSelected = element.fontFamilyLabel === f.label;
              return (
                <button
                  key={`${f.label}-${idx}`}
                  type="button"
                  className={`font-family-item ${isSelected ? 'active' : ''}`}
                  style={{ fontFamily: f.css }}
                  onClick={() => handleSelectFont(f)}
                >
                  <span>{f.label}</span>
                  {f.alias && <span className="font-family-alias"> {f.alias}</span>}
                  {f.isDocumentFont && <span className="font-family-alias"> (Document font)</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Text Color */}
      <div style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className={`ctx-btn ${openMenu === 'color' ? 'active' : ''}`}
          title="Color"
          onClick={() => setOpenMenu((m) => (m === 'color' ? null : 'color'))}
        >
          <IconPalette size={19} />
          <IconCaretDown size={11} />
        </button>

        {openMenu === 'color' && (
          <ColorPaletteDropdown
            selectedColor={element.color}
            onSelectColor={(c) => {
              onUpdate({ color: c });
              setOpenMenu(null);
            }}
            onPickFromPage={() => {
              setOpenMenu(null);
              onStartEyedropper();
            }}
          />
        )}
      </div>

      {/* Create Link */}
      <button
        type="button"
        className={`ctx-btn ${element.linkUrl ? 'active' : ''}`}
        title="Create a link"
        onClick={onConvertToLink}
      >
        <IconLink size={18} />
      </button>

      {/* Move */}
      <button
        type="button"
        className="ctx-btn"
        title="Move"
        style={{ cursor: 'move' }}
        onMouseDown={onStartMove}
      >
        <IconMove size={18} />
      </button>

      {/* Duplicate */}
      <button
        type="button"
        className="ctx-btn"
        title="Duplicate"
        onClick={onDuplicate}
      >
        <IconClone size={18} />
      </button>

      {/* Delete */}
      <button
        type="button"
        className="ctx-btn"
        title="Delete"
        onClick={onDelete}
      >
        <IconTrash size={18} />
      </button>
    </div>
  );
};
