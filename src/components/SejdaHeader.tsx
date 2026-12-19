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
  'OCR': 'compress',
  'Merge': 'merge',
  'Extract Pages': 'extract-pages',
  'Delete Pages': 'delete-pages',
  'PDF to Word': 'pdf-to-word',
  'Word to PDF': 'word-to-pdf',
  'JPG to PDF': 'image-to-pdf',
};

const ALL_TOOLS_COLUMNS = [
  [
    {
      title: 'RECENT',
      items: [
        { name: 'Compress', color: '#E6F5FA', text: '#0099CC', icon: '⤢' },
        { name: 'Edit', color: '#E6F2FD', text: '#0282E5', icon: '✎' },
        { name: 'Extract Pages', color: '#E9F8EB', text: '#4CAF50', icon: '↗' },
        { name: 'Merge', color: '#E9F8EB', text: '#4CAF50', icon: '⑂' },
        { name: 'Crop', color: '#FCE8F3', text: '#D81B60', icon: '◰' },
      ],
    },
  ],
  [
    {
      title: 'MERGE',
      items: [
        { name: 'Alternate & Mix', color: '#E9F8EB', text: '#4CAF50', icon: '⇄' },
        { name: 'Merge', color: '#E9F8EB', text: '#4CAF50', icon: '⑂' },
        { name: 'Organize', color: '#E9F8EB', text: '#4CAF50', icon: '⊞' },
      ],
    },
    {
      title: 'SPLIT',
      items: [
        { name: 'Extract Pages', color: '#E9F8EB', text: '#4CAF50', icon: '↗' },
        { name: 'Split by pages', color: '#E9F8EB', text: '#4CAF50', icon: '◫' },
        { name: 'Split by bookmarks', color: '#E9F8EB', text: '#4CAF50', icon: '⚑' },
        { name: 'Split in half', color: '#E9F8EB', text: '#4CAF50', icon: '▥' },
        { name: 'Split by size', color: '#E9F8EB', text: '#4CAF50', icon: '◔' },
        { name: 'Split by text', color: '#E9F8EB', text: '#4CAF50', icon: 'A' },
      ],
    },
  ],
  [
    {
      title: 'EDIT & SIGN',
      items: [
        { name: 'Edit', color: '#E6F2FD', text: '#0282E5', icon: '✎' },
        { name: 'Fill & Sign', color: '#E6F2FD', text: '#0282E5', icon: '✍' },
        { name: 'Create Forms', color: '#E6F2FD', text: '#0282E5', icon: '▤' },
        { name: 'Delete Pages', color: '#E6F2FD', text: '#0282E5', icon: '🗑' },
      ],
    },
    {
      title: 'COMPRESS',
      items: [{ name: 'Compress', color: '#E6F5FA', text: '#0099CC', icon: '⤢' }],
    },
    {
      title: 'SECURITY',
      items: [
        { name: 'Protect', color: '#E8F3FC', text: '#1976D2', icon: '🔒' },
        { name: 'Unlock', color: '#E8F3FC', text: '#1976D2', icon: '🔓' },
        { name: 'Watermark', color: '#E8F3FC', text: '#1976D2', icon: '💧' },
        { name: 'Flatten', color: '#E8F3FC', text: '#1976D2', icon: '⫶' },
        { name: 'Redact', color: '#E8F3FC', text: '#1976D2', icon: '⊘', isNew: true },
      ],
    },
  ],
  [
    {
      title: 'CONVERT FROM PDF',
      items: [
        { name: 'PDF to Excel', color: '#FFF0E5', text: '#EF6C00', icon: 'X' },
        { name: 'PDF to JPG', color: '#FFF0E5', text: '#EF6C00', icon: '🖼' },
        { name: 'PDF to PowerPoint', color: '#FFF0E5', text: '#EF6C00', icon: 'P' },
        { name: 'PDF to Text', color: '#FFF0E5', text: '#EF6C00', icon: '≡' },
        { name: 'PDF to Word', color: '#FFF0E5', text: '#EF6C00', icon: 'W' },
      ],
    },
    {
      title: 'CONVERT TO PDF',
      items: [
        { name: 'HTML to PDF', color: '#F3E8FD', text: '#7E57C2', icon: '⟨⟩' },
        { name: 'JPG to PDF', color: '#F3E8FD', text: '#7E57C2', icon: '🖼' },
        { name: 'Word to PDF', color: '#F3E8FD', text: '#7E57C2', icon: 'W' },
      ],
    },
  ],
  [
    {
      title: 'OTHER',
      items: [
        { name: 'Bates Numbering', color: '#FCE8F3', text: '#D81B60', icon: '#' },
        { name: 'Create Bookmarks', color: '#FCE8F3', text: '#D81B60', icon: '🔖' },
        { name: 'Crop', color: '#FCE8F3', text: '#D81B60', icon: '◰' },
        { name: 'Edit Metadata', color: '#FCE8F3', text: '#D81B60', icon: 'ℹ' },
        { name: 'Extract Images', color: '#FCE8F3', text: '#D81B60', icon: '↗' },
        { name: 'Flip', color: '#FCE8F3', text: '#D81B60', icon: '⇄', isNew: true },
        { name: 'Grayscale', color: '#FCE8F3', text: '#D81B60', icon: '◐' },
        { name: 'Header & Footer', color: '#FCE8F3', text: '#D81B60', icon: 'H' },
        { name: 'N-up', color: '#FCE8F3', text: '#D81B60', icon: '⊞' },
        { name: 'Page Numbers', color: '#FCE8F3', text: '#D81B60', icon: '⇅' },
      ],
    },
  ],
  [
    {
      title: '\u00A0',
      items: [
        { name: 'Rename', color: '#FCE8F3', text: '#D81B60', icon: 'I' },
        { name: 'Repair', color: '#FCE8F3', text: '#D81B60', icon: '🔧' },
        { name: 'Resize', color: '#FCE8F3', text: '#D81B60', icon: '✥' },
        { name: 'Rotate', color: '#FCE8F3', text: '#D81B60', icon: '↻' },
        { name: 'Remove annotations', color: '#FCE8F3', text: '#D81B60', icon: '⌫', isNew: true },
      ],
    },
    {
      title: 'SCANS',
      items: [
        { name: 'Deskew', color: '#FCEAEA', text: '#D32F2F', icon: '⟋' },
        { name: 'OCR', color: '#FCEAEA', text: '#D32F2F', icon: '⊡' },
      ],
    },
    {
      title: 'AUTOMATE',
      items: [{ name: 'Workflows', color: '#EEEEEE', text: '#555555', icon: '⚙', isNew: true }],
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
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setAllToolsOpen(false);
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
          onClick={() => setAllToolsOpen((v) => !v)}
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
              { id: 'extract-pages', label: 'Extract' },
              { id: 'delete-pages', label: 'Delete Pages' },
              { id: 'compress', label: 'Compress + OCR' },
              { id: 'merge', label: 'Merge' },
              { id: 'image-to-pdf', label: 'Image to PDF' },
            ] as Array<{ id: ActiveToolId; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className="sejda-nav-link"
              style={{
                color: activeTool === item.id ? '#00bb88' : undefined,
                fontWeight: activeTool === item.id ? 600 : undefined,
              }}
              onClick={() => {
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
