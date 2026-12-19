import React, { useRef, useState, useEffect } from 'react';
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
  onShowToast: (msg: string) => void;
  isLoading: boolean;
}

export const UploadScreen: React.FC<UploadScreenProps> = ({
  onUploadFile,
  onStartBlank,
  onOpenUrlModal,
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
    </div>
  );
};
