import React, { useState, useRef, useEffect } from 'react';
import { ActiveToolId } from '../types';
import { SITE_CONFIG } from '../config/site';
import { SejdaLogoSvg, IconAngleDown, IconGlobe } from './SejdaIcons';

interface SejdaHeaderProps {
  activeTool: ActiveToolId;
  onSelectTool: (tool: ActiveToolId) => void;
  onResetToUpload: () => void;
  onShowToast: (msg: string) => void;
}

const TOOL_NAME_TO_ID: Record<string, ActiveToolId> = {
  'Edit': 'edit',
  'Fill & Sign': 'edit',
  'Create Forms': 'edit',
  'Compress': 'compress',
  'Compress + OCR': 'compress',
  'OCR': 'compress',
  'Merge': 'merge',
  'Extract Pages': 'extract-pages',
  'Delete Pages': 'delete-pages',
  'PDF to Word': 'pdf-to-word',
  'Word to PDF': 'word-to-pdf',
  'JPG to PDF': 'image-to-pdf',
  'Image to PDF': 'image-to-pdf',
  'Signature Background Remover': 'signature-bg-remover',
  'Blur Remover': 'blur-remover',
  'GIF Background Remover': 'gif-bg-remover',
};

const BG_REMOVER_SUBMENU: Array<{
  id: ActiveToolId;
  label: string;
  desc: string;
  color: string;
  text: string;
  icon: string;
}> = [
  {
    id: 'signature-bg-remover',
    label: 'Signature Background Remover',
    desc: 'Remove paper background to transparent PNG',
    color: '#E6F2FD',
    text: '#0282E5',
    icon: '✍',
  },
  {
    id: 'blur-remover',
    label: 'Blur Remover',
    desc: 'Sharpen out-of-focus photos & text',
    color: '#E8F7EA',
    text: '#43A047',
    icon: '✨',
  },
  {
    id: 'gif-bg-remover',
    label: 'GIF Background Remover',
    desc: 'Remove background across animated GIF frames',
    color: '#F3E8FD',
    text: '#7E57C2',
    icon: '🎞',
  },
];

const ALL_TOOLS_COLUMNS: Array<
  Array<{
    title: string;
    items: Array<{ name: string; color: string; text: string; icon: string; isNew?: boolean }>;
  }>
> = [
  [
    {
      title: 'EDIT & SIGN',
      items: [
        { name: 'Edit', color: '#E6F2FD', text: '#0282E5', icon: '✎' },
        { name: 'Fill & Sign', color: '#E6F2FD', text: '#0282E5', icon: '✍' },
        { name: 'Delete Pages', color: '#E6F2FD', text: '#0282E5', icon: '🗑' },
      ],
    },
  ],
  [
    {
      title: 'MERGE & SPLIT',
      items: [
        { name: 'Merge', color: '#E9F8EB', text: '#4CAF50', icon: '⑂' },
        { name: 'Extract Pages', color: '#E9F8EB', text: '#4CAF50', icon: '↗' },
      ],
    },
  ],
  [
    {
      title: 'CONVERT',
      items: [
        { name: 'PDF to Word', color: '#FFF0E5', text: '#EF6C00', icon: 'W' },
        { name: 'Word to PDF', color: '#F3E8FD', text: '#7E57C2', icon: 'W' },
        { name: 'Image to PDF', color: '#FCE8F3', text: '#D81B60', icon: '🖼' },
      ],
    },
  ],
  [
    {
      title: 'COMPRESS & OCR',
      items: [
        { name: 'Compress + OCR', color: '#E6F5FA', text: '#0099CC', icon: '⤢' },
      ],
    },
  ],
  [
    {
      title: 'BG REMOVER',
      items: [
        { name: 'Signature Background Remover', color: '#E6F2FD', text: '#0282E5', icon: '✍', isNew: true },
        { name: 'Blur Remover', color: '#E8F7EA', text: '#43A047', icon: '✨', isNew: true },
        { name: 'GIF Background Remover', color: '#F3E8FD', text: '#7E57C2', icon: '🎞', isNew: true },
      ],
    },
  ],
];

export const SejdaHeader: React.FC<SejdaHeaderProps> = ({
  activeTool,
  onSelectTool,
  onResetToUpload,
  onShowToast,
}) => {
  const [allToolsOpen, setAllToolsOpen] = useState(false);
  const [bgMenuOpen, setBgMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  const isBgToolActive =
    activeTool === 'signature-bg-remover' ||
    activeTool === 'blur-remover' ||
    activeTool === 'gif-bg-remover';

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setAllToolsOpen(false);
        setBgMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <header className="sejda-header" ref={headerRef}>
      <div className="sejda-header-left">
        <a
          className="sejda-brand"
          onClick={(e) => {
            e.preventDefault();
            onResetToUpload();
          }}
          href="#top"
        >
          <SejdaLogoSvg size={28} />
          <span className="sejda-brand-name">{SITE_CONFIG.name}</span>
        </a>

        <button
          type="button"
          className={`sejda-all-tools-btn ${allToolsOpen ? 'active' : ''}`}
          onClick={() => {
            setBgMenuOpen(false);
            setAllToolsOpen((v) => !v);
          }}
        >
          <span>All Tools</span>
          <IconAngleDown size={11} />
        </button>

        <nav className="sejda-nav-links">
          {(
            [
              { id: 'edit', label: 'Edit' },
              { id: 'pdf-to-word', label: 'PDF to Word' },
              { id: 'word-to-pdf', label: 'Word to PDF' },
              { id: 'compress', label: 'Compress + OCR' },
            ] as Array<{ id: ActiveToolId; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className="sejda-nav-link"
              style={{
                color: activeTool === item.id ? '#00bb88' : undefined,
                fontWeight: activeTool === item.id ? 700 : undefined,
              }}
              onClick={() => {
                setBgMenuOpen(false);
                if (item.id === 'edit' && activeTool === 'edit') {
                  onResetToUpload();
                } else {
                  onSelectTool(item.id);
                }
              }}
            >
              {item.label}
            </button>
          ))}

          {/* Separate BG Remover dropdown menu with sub-menus */}
          <div className="sejda-bg-menu-wrap">
            <button
              type="button"
              className="sejda-nav-link"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                color: isBgToolActive || bgMenuOpen ? '#00bb88' : undefined,
                fontWeight: isBgToolActive ? 700 : undefined,
              }}
              onClick={() => {
                setAllToolsOpen(false);
                setBgMenuOpen((v) => !v);
              }}
            >
              <span>BG Remover</span>
              <IconAngleDown size={11} />
            </button>

            {bgMenuOpen && (
              <div className="sejda-bg-submenu">
                {BG_REMOVER_SUBMENU.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    className={`sejda-bg-subitem ${activeTool === sub.id ? 'active' : ''}`}
                    onClick={() => {
                      setBgMenuOpen(false);
                      onSelectTool(sub.id);
                    }}
                  >
                    <span
                      className="all-tools-dot"
                      style={{ backgroundColor: sub.color, color: sub.text, width: 28, height: 28, fontSize: 13 }}
                    >
                      {sub.icon}
                    </span>
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontSize: 14.5, fontWeight: 600, color: activeTool === sub.id ? '#00bb88' : '#222' }}>
                        {sub.label}
                      </div>
                      <div style={{ fontSize: 12, color: '#777', marginTop: 1 }}>{sub.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </nav>
      </div>

      <div className="sejda-header-right">
        <span
          className="sejda-saves-badge"
          style={{ background: '#e7f8f2', color: '#00996f', fontWeight: 600 }}
        >
          Free &amp; Unlimited
        </span>
        <button type="button" className="sejda-nav-link" onClick={() => onShowToast('100% Free Forever — Unlimited files, pages & exports')}>
          No Limits
        </button>
        <button type="button" className="sejda-nav-link" onClick={() => onShowToast('100% Private — Files stay inside your browser and are never uploaded')}>
          Privacy
        </button>
        <button
          type="button"
          className="sejda-nav-link"
          title="Language"
          style={{ display: 'inline-flex', alignItems: 'center' }}
          onClick={() => onShowToast('Language: English (US)')}
        >
          <IconGlobe size={18} />
        </button>
      </div>

      {allToolsOpen && (
        <div className="all-tools-mega">
          <button
            type="button"
            className="all-tools-close"
            onClick={() => setAllToolsOpen(false)}
            aria-label="Close All Tools"
          >
            ×
          </button>
          <div className="all-tools-grid">
            {ALL_TOOLS_COLUMNS.map((col, idx) => (
              <div key={idx} className="all-tools-col-group">
                {col.map((cat) => (
                  <div key={cat.title}>
                    <div className="all-tools-cat-title">{cat.title}</div>
                    {cat.items.map((item) => (
                      <div
                        key={item.name}
                        className="all-tools-item"
                        onClick={() => {
                          setAllToolsOpen(false);
                          const mapped = TOOL_NAME_TO_ID[item.name];
                          if (mapped) {
                            if (mapped === 'edit' && activeTool === 'edit') onResetToUpload();
                            else onSelectTool(mapped);
                          } else {
                            onShowToast(`${item.name} — coming soon! Try our 8 live tools in the top bar.`);
                          }
                        }}
                      >
                        <span
                          className="all-tools-dot"
                          style={{ backgroundColor: item.color, color: item.text }}
                        >
                          {item.icon}
                        </span>
                        <span>{item.name}</span>
                        {'isNew' in item && item.isNew && (
                          <span className="all-tools-new-badge">New</span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </header>
  );
};
