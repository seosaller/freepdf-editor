import React, { useRef, useState, useEffect } from 'react';
import { ActiveToolId } from '../types';
import { SITE_CONFIG } from '../config/site';
import {
  IconPdfFile,
  IconCaretDown,
  IconDropbox,
  IconGoogleDrive,
  IconOneDrive,
  IconWebLink,
} from './SejdaIcons';

interface UploadScreenProps {
  onUploadFile: (file: File) => void;
  onStartBlank: () => void;
  onOpenUrlModal: () => void;
  onSelectTool: (tool: ActiveToolId) => void;
  onShowToast: (msg: string) => void;
  isLoading: boolean;
}

const MOST_POPULAR_TOOLS: Array<{
  toolId: ActiveToolId;
  title: string;
  desc: string;
  bg: string;
  fg: string;
  icon: string;
  isEditor?: boolean;
  isNew?: boolean;
}> = [
  {
    toolId: 'edit',
    title: 'PDF Editor',
    desc: 'Edit PDF files for free. Fill & sign PDF. Add text, links, images and shapes. Edit existing PDF text. Annotate PDF',
    bg: '#E6F2FD',
    fg: '#2196F3',
    icon: '✎',
    isEditor: true,
  },
  {
    toolId: 'compress',
    title: 'Compress + OCR',
    desc: 'Reduce the size of your PDF & add searchable OCR text',
    bg: '#E3F5FC',
    fg: '#0099CC',
    icon: '⤢',
  },
  {
    toolId: 'delete-pages',
    title: 'Delete Pages',
    desc: 'Remove pages from a PDF document',
    bg: '#E8F3FC',
    fg: '#1976D2',
    icon: '🗑',
  },
  {
    toolId: 'merge',
    title: 'Merge',
    desc: 'Combine multiple PDFs and images into one',
    bg: '#E8F7EA',
    fg: '#43A047',
    icon: '⑂',
  },
  {
    toolId: 'extract-pages',
    title: 'Extract Pages',
    desc: 'Get a new document containing only the desired pages',
    bg: '#EDF7E4',
    fg: '#689F38',
    icon: '↗',
  },
  {
    toolId: 'image-to-pdf',
    title: 'Image to PDF',
    desc: 'Convert JPG, PNG, and WEBP images into a PDF document',
    bg: '#FCE8F3',
    fg: '#D81B60',
    icon: '🖼',
  },
  {
    toolId: 'edit',
    title: 'Fill & Sign',
    desc: 'Add signature to PDF. Fill out PDF forms',
    bg: '#E6F2FD',
    fg: '#0282E5',
    icon: '✍',
    isEditor: true,
  },
  {
    toolId: 'pdf-to-word',
    title: 'PDF To Word',
    desc: 'Convert from PDF to Word (.docx) preserving fonts & format',
    bg: '#FFF0E5',
    fg: '#EF6C00',
    icon: 'W',
  },
  {
    toolId: 'word-to-pdf',
    title: 'Word To PDF',
    desc: 'Convert Word (.docx) to PDF preserving fonts, links & layout',
    bg: '#F3E8FD',
    fg: '#7E57C2',
    icon: 'W',
  },
  {
    toolId: 'signature-bg-remover',
    title: 'Signature BG Remover',
    desc: 'Remove paper background from signature to transparent PNG',
    bg: '#E6F2FD',
    fg: '#0282E5',
    icon: '✍',
    isNew: true,
  },
  {
    toolId: 'blur-remover',
    title: 'Blur Remover',
    desc: 'De-blur and sharpen blurry photos, scans & documents',
    bg: '#E8F7EA',
    fg: '#43A047',
    icon: '✨',
    isNew: true,
  },
  {
    toolId: 'gif-bg-remover',
    title: 'GIF BG Remover',
    desc: 'Remove backgrounds across every frame of an animated GIF',
    bg: '#F3E8FD',
    fg: '#7E57C2',
    icon: '🎞',
    isNew: true,
  },
];

export const UploadScreen: React.FC<UploadScreenProps> = ({
  onUploadFile,
  onStartBlank,
  onOpenUrlModal,
  onSelectTool,
  onShowToast,
  isLoading,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      onShowToast('Please select a valid .pdf file.');
      return;
    }
    onUploadFile(file);
  };

  return (
    <div>
      <section className="sejda-hero">
        <h1>
          Online PDF editor<span className="beta">FREE</span>
        </h1>
        <div className="h2-lookalike">{SITE_CONFIG.tagline}</div>
      </section>

      <div className="upload-wave-wrapper">
        {/* Top wave separator matching Sejda */}
        <svg className="upload-wave-top" viewBox="0 0 1440 76" preserveAspectRatio="none">
          <path d="M0,76 C360,-10 1080,-10 1440,56 L1440,76 L0,76 Z" fill="#FBFBFB" />
          <path d="M0,76 C380,4 1060,4 1440,64 L1440,76 L0,76 Z" fill="#F5F5F5" />
        </svg>

        <div
          className={`upload-zone-body ${dragOver ? 'drag-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
        >
          <div className="upload-split-group" ref={dropdownRef}>
            <button
              type="button"
              className="upload-main-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
            >
              <IconPdfFile size={22} />
              <span>{isLoading ? 'Loading PDF...' : 'Upload PDF file'}</span>
            </button>
            <button
              type="button"
              className={`upload-caret-btn ${dropdownOpen ? 'open' : ''}`}
              onClick={() => setDropdownOpen((v) => !v)}
              aria-label="More upload options"
            >
              <IconCaretDown size={11} />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              style={{ display: 'none' }}
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = '';
              }}
            />

            {dropdownOpen && (
              <div className="upload-dropdown-menu">
                <button
                  type="button"
                  className="upload-dropdown-item"
                  onClick={() => {
                    setDropdownOpen(false);
                    fileInputRef.current?.click();
                  }}
                >
                  <IconDropbox size={21} />
                  <span>Dropbox</span>
                </button>
                <button
                  type="button"
                  className="upload-dropdown-item"
                  onClick={() => {
                    setDropdownOpen(false);
                    fileInputRef.current?.click();
                  }}
                >
                  <IconGoogleDrive size={21} />
                  <span>Google Drive</span>
                </button>
                <button
                  type="button"
                  className="upload-dropdown-item"
                  onClick={() => {
                    setDropdownOpen(false);
                    fileInputRef.current?.click();
                  }}
                >
                  <IconOneDrive size={21} />
                  <span>OneDrive</span>
                </button>
                <button
                  type="button"
                  className="upload-dropdown-item"
                  onClick={() => {
                    setDropdownOpen(false);
                    onOpenUrlModal();
                  }}
                >
                  <IconWebLink size={21} color="#E0452C" />
                  <span>Web Address (URL)</span>
                </button>
              </div>
            )}
          </div>

          <div>
            <button type="button" className="blank-doc-link" onClick={onStartBlank}>
              or start with a blank document
            </button>
          </div>

          <div className="upload-limits-note">
            <div>{SITE_CONFIG.privacyLine1}</div>
            <div>{SITE_CONFIG.privacyLine2}</div>
            <div style={{ marginTop: 10 }}>
              <a href="#terms" onClick={(e) => e.preventDefault()}>
                Terms of Use
              </a>{' '}
              and{' '}
              <a href="#privacy" onClick={(e) => e.preventDefault()}>
                Privacy Policy
              </a>
            </div>
          </div>
        </div>

        {/* Bottom wave separator */}
        <svg className="upload-wave-bottom" viewBox="0 0 1200 46" preserveAspectRatio="none">
          <path d="M0,12 C320,48 880,-10 1200,20 L1200,46 L0,46 Z" fill="#FBFBFB" />
          <path d="M0,18 C340,48 880,-2 1200,26 L1200,46 L0,46 Z" fill="#FFFFFF" />
        </svg>
      </div>

      <div className="offline-banner">
        <span
          className="offline-pill-wrap"
          onClick={() => onShowToast('Everything runs 100% privately right inside your browser with no limits!')}
        >
          <span className="offline-badge">{SITE_CONFIG.unlimitedBadge}</span>
          <span>{SITE_CONFIG.unlimitedBannerText}</span>
        </span>
      </div>

      <section className="landing-howto">
        <h2>How To Edit PDF Files Online For Free</h2>
        <p>
          Edit &amp; Sign PDF files online for free. Fill out PDF forms online. Change PDF text.
          Add text to PDF. Edit existing PDF text. Add image to PDF. Create links in PDF. Edit
          hyperlinks in PDF.
        </p>
      </section>

      <section className="most-popular-section">
        <svg className="most-popular-wave" viewBox="0 0 1440 74" preserveAspectRatio="none">
          <path d="M0,44 C260,8 460,54 740,26 C1020,-2 1240,38 1440,18 L1440,74 L0,74 Z" fill="#F6EFE6" />
          <path d="M0,56 C290,22 500,62 780,34 C1040,8 1240,48 1440,28 L1440,74 L0,74 Z" fill="#F0E4D6" />
        </svg>
        <div className="most-popular-inner">
          <h3 className="most-popular-heading">MOST POPULAR</h3>
          <div className="most-popular-grid">
            {MOST_POPULAR_TOOLS.map((item) => (
              <button
                key={item.title}
                type="button"
                className="most-popular-card"
                onClick={() => {
                  if (item.isEditor) {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    fileInputRef.current?.click();
                  } else {
                    onSelectTool(item.toolId);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
              >
                <div className="most-popular-card-head">
                  <span
                    className="most-popular-icon"
                    style={{ backgroundColor: item.bg, color: item.fg }}
                  >
                    {item.icon}
                  </span>
                  <span className="most-popular-title">{item.title}</span>
                  {item.isNew && (
                    <span className="all-tools-new-badge" style={{ marginLeft: 'auto' }}>
                      New
                    </span>
                  )}
                </div>
                <div className="most-popular-desc">{item.desc}</div>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
