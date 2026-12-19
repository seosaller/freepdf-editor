import React, { useState } from 'react';
import { ActiveToolId, PdfPageData } from '../types';
import {
  IconCheckCircle,
  IconDownload,
  IconCaretDown,
  IconGoogleDrive,
  IconShare,
  IconPrint,
  IconPdfFile,
  IconTrash,
} from './SejdaIcons';

interface ResultsScreenProps {
  fileName: string;
  pdfBlobUrl: string;
  previewPages: PdfPageData[];
  onRenameFile: (newName: string) => void;
  onBackToEditing: () => void;
  onStartOver: () => void;
  onSelectTool?: (tool: ActiveToolId) => void;
  onShowToast: (msg: string) => void;
}

const SIDEBAR_TOOLS = [
  { name: 'Edit', color: '#E6F2FD', text: '#0282E5', icon: '✎' },
  { name: 'Compress', color: '#E6F5FA', text: '#0099CC', icon: '⤢' },
  { name: 'Extract Pages', color: '#E9F8EB', text: '#4CAF50', icon: '↗' },
  { name: 'Merge', color: '#E9F8EB', text: '#4CAF50', icon: '⑂' },
  { name: 'Crop', color: '#FCE8F3', text: '#D81B60', icon: '◰' },
  { name: 'Protect', color: '#E8F3FC', text: '#1976D2', icon: '🔒' },
  { name: 'Watermark', color: '#E8F3FC', text: '#1976D2', icon: '💧' },
  { name: 'Rotate', color: '#FCE8F3', text: '#D81B60', icon: '↻' },
];

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  fileName,
  pdfBlobUrl,
  previewPages,
  onRenameFile,
  onBackToEditing,
  onStartOver,
  onSelectTool,
  onShowToast,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(fileName);
  const [previewExpanded, setPreviewExpanded] = useState(true);
  const [showMoreTools, setShowMoreTools] = useState(false);
  const [toolSearch, setToolSearch] = useState('');
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [feedback, setFeedback] = useState<'happy' | 'sad' | null>(null);

  const triggerDownload = () => {
    const a = document.createElement('a');
    a.href = pdfBlobUrl;
    a.download = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handlePrint = () => {
    const iframe = document.getElementById('sejda-result-preview-iframe') as HTMLIFrameElement | null;
    if (iframe?.contentWindow) {
      iframe.contentWindow.print();
    } else {
      window.open(pdfBlobUrl, '_blank');
    }
  };

  const filteredTools = SIDEBAR_TOOLS.filter((t) =>
    t.name.toLowerCase().includes(toolSearch.trim().toLowerCase())
  );
  const displayedTools = showMoreTools || toolSearch.trim() ? filteredTools : filteredTools.slice(0, 5);

  return (
    <div className="results-overlay">
      <button
        type="button"
        className="results-close-x"
        onClick={onBackToEditing}
        title="Close results"
      >
        ×
      </button>

      <div className="results-heading">
        <IconCheckCircle size={30} />
        <span>Your document is ready</span>
      </div>

      <div className="results-card-shell">
        {/* Left Main Download & Preview Card */}
        <div className="results-main-pane">
          <div className="results-download-top">
            <div className="results-filename-row">
              <IconPdfFile size={17} />
              {editingName ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (nameDraft.trim()) onRenameFile(nameDraft.trim());
                    setEditingName(false);
                  }}
                  style={{ display: 'inline-flex', gap: 6 }}
                >
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    autoFocus
                    style={{ padding: '2px 8px', border: '1px solid #00bb88', borderRadius: 3, fontSize: 13.5 }}
                  />
                  <button type="submit" className="btn-sejda-green" style={{ padding: '2px 8px', fontSize: 12 }}>
                    Save
                  </button>
                </form>
              ) : (
                <>
                  <span>{fileName}</span>
                  <button
                    type="button"
                    title="Rename file"
                    onClick={() => {
                      setNameDraft(fileName);
                      setEditingName(true);
                    }}
                    style={{
                      background: 'none',
                      border: '1px solid #00bb88',
                      borderRadius: 3,
                      color: '#00bb88',
                      width: 22,
                      height: 22,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      fontSize: 12,
                    }}
                  >
                    ✎
                  </button>
                </>
              )}
            </div>

            <div className="results-action-row">
              <div className="results-download-split">
                <button type="button" className="results-download-btn" onClick={triggerDownload}>
                  <IconDownload size={18} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  className="results-download-caret"
                  onClick={() => setDownloadMenuOpen((v) => !v)}
                  aria-label="Download options"
                >
                  <IconCaretDown size={11} />
                </button>

                {downloadMenuOpen && (
                  <div className="sejda-dropdown-panel" style={{ minWidth: 244, top: 'calc(100% + 4px)' }}>
                    <button
                      type="button"
                      className="sejda-dropdown-option"
                      onClick={() => {
                        setDownloadMenuOpen(false);
                        triggerDownload();
                      }}
                    >
                      Download PDF
                    </button>
                    <button
                      type="button"
                      className="sejda-dropdown-option"
                      onClick={() => {
                        setDownloadMenuOpen(false);
                        window.open(pdfBlobUrl, '_blank');
                      }}
                    >
                      Open in new tab
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="results-mint-icon-btn"
                title="Save to Google Drive"
                onClick={() => onShowToast('Download the PDF to upload it to Google Drive.')}
              >
                <IconGoogleDrive size={20} />
              </button>

              <button
                type="button"
                className="results-mint-icon-btn"
                title="Share"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  onShowToast('Link copied to clipboard');
                }}
              >
                <IconShare size={18} />
              </button>

              <button type="button" className="results-mint-icon-btn" title="Print" onClick={handlePrint}>
                <IconPrint size={18} />
              </button>
            </div>
          </div>

          <div className="results-preview-bar">
            <span />
            <button
              type="button"
              onClick={() => setPreviewExpanded((v) => !v)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: '#666' }}
              title={previewExpanded ? 'Collapse preview' : 'Expand preview'}
            >
              {previewExpanded ? '⌃' : '⌄'}
            </button>
            <button
              type="button"
              onClick={() => window.open(pdfBlobUrl, '_blank')}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: '#666' }}
              title="Fullscreen preview"
            >
              ⛶
            </button>
          </div>

          {previewExpanded && (
            <div
              style={{
                background: '#1e2630',
                height: 520,
                overflowY: 'auto',
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 16,
              }}
            >
              {previewPages.map((pg, idx) => (
                <div
                  key={pg.id}
                  style={{
                    background: '#ffffff',
                    boxShadow: '0 2px 12px rgba(0,0,0,0.45)',
                    width: '88%',
                    maxWidth: 540,
                    aspectRatio: `${pg.widthPt} / ${pg.heightPt}`,
                  }}
                >
                  {pg.renderDataUrl && (
                    <img
                      src={pg.renderDataUrl}
                      alt={`Exported page ${idx + 1}`}
                      style={{ width: '100%', height: '100%', display: 'block' }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Sidebar */}
        <aside className="results-sidebar">
          <div className="results-sidebar-title">CONTINUE EDITING THIS DOCUMENT</div>
          <input
            type="text"
            placeholder="🔍 Search tools"
            value={toolSearch}
            onChange={(e) => setToolSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '7px 10px',
              border: '1px solid #dddddd',
              borderRadius: 4,
              fontSize: 13.5,
              marginBottom: 12,
            }}
          />

          <div>
            {displayedTools.map((tool) => (
              <button
                key={tool.name}
                type="button"
                className="results-tool-link"
                style={{ width: '100%' }}
                onClick={() => {
                  if (tool.name === 'Edit') onBackToEditing();
                  else if (tool.name === 'Compress') onSelectTool?.('compress');
                  else if (tool.name === 'Extract Pages') onSelectTool?.('extract-pages');
                  else if (tool.name === 'Merge') onSelectTool?.('merge');
                  else onShowToast(`${tool.name}: return to editor or download your updated PDF.`);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <span className="all-tools-dot" style={{ backgroundColor: tool.color, color: tool.text }}>
                    {tool.icon}
                  </span>
                  <span>{tool.name}</span>
                </span>
                <span style={{ color: '#bbbbbb' }}>&rsaquo;</span>
              </button>
            ))}
          </div>

          <div style={{ textAlign: 'right', marginBottom: 18 }}>
            <button
              type="button"
              onClick={() => setShowMoreTools((v) => !v)}
              style={{ background: 'none', border: 'none', fontSize: 11, color: '#888888', cursor: 'pointer', fontWeight: 600 }}
            >
              {showMoreTools ? 'SHOW LESS ▴' : 'SHOW MORE ▾'}
            </button>
          </div>

          <button type="button" className="results-mint-action" onClick={onBackToEditing}>
            <span>←</span>
            <span>Back to editing</span>
          </button>
          <button type="button" className="results-mint-action" onClick={onStartOver}>
            <span>Start over</span>
            <span>↺</span>
          </button>
          <button type="button" className="results-mint-action" onClick={onStartOver}>
            <span>Delete files</span>
            <IconTrash size={14} />
          </button>

          <div style={{ marginTop: 18, textAlign: 'center', fontSize: 13, color: '#666', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <span>How did it go?</span>
            <button
              type="button"
              onClick={() => {
                setFeedback('happy');
                onShowToast('Thank you for your feedback!');
              }}
              style={{
                background: feedback === 'happy' ? '#e6f8f2' : 'none',
                border: 'none',
                borderRadius: '50%',
                fontSize: 18,
                cursor: 'pointer',
              }}
            >
              ☺
            </button>
            <button
              type="button"
              onClick={() => {
                setFeedback('sad');
                onShowToast('Thank you for your feedback!');
              }}
              style={{
                background: feedback === 'sad' ? '#fdeaea' : 'none',
                border: 'none',
                borderRadius: '50%',
                fontSize: 18,
                cursor: 'pointer',
              }}
            >
              ☹
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
