import React, { useEffect, useRef, useState } from 'react';
import { ActiveToolId, PdfPageData } from '../types';
import { AUTO_DELETE_MINUTES, AUTO_DELETE_MS, MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB, SITE_CONFIG } from '../config/site';
import { loadPdfDocument } from '../utils/pdfEngine';
import {
  compressPdfWithOcr,
  extractPdfPages,
  imagesToPdf,
  mergePdfFiles,
  parsePageRanges,
  pdfToWordDocx,
  renderPdfThumbnails,
  wordToPdfBytes,
} from '../utils/pdfToolsEngine';
import {
  IconCheckCircle,
  IconDownload,
  IconPdfFile,
  IconTrash,
} from './SejdaIcons';

interface ToolOutcome {
  fileName: string;
  blobUrl: string;
  fileSizeBytes: number;
  originalSizeBytes?: number;
  previewPages?: PdfPageData[];
  ocrText?: string;
  docxPreviewLines?: string[];
  isDocx?: boolean;
}

type PdfSuiteToolId = Exclude<
  ActiveToolId,
  'edit' | 'signature-bg-remover' | 'blur-remover' | 'gif-bg-remover'
>;

interface PdfToolsSuiteProps {
  toolId: PdfSuiteToolId;
  onSwitchTool: (tool: ActiveToolId) => void;
  onShowToast: (msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const TOOL_META: Record<
  PdfSuiteToolId,
  { title: string; subtitle: string; buttonLabel: string; accept: string; multiple: boolean }
> = {
  'pdf-to-word': {
    title: 'PDF to Word',
    subtitle: 'Convert PDF files to editable Word (.docx) documents for free',
    buttonLabel: 'Upload PDF file',
    accept: '.pdf,application/pdf',
    multiple: false,
  },
  'word-to-pdf': {
    title: 'Word to PDF',
    subtitle: 'Convert Word (.docx) documents to PDF files for free',
    buttonLabel: 'Upload Word (.docx) file',
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    multiple: false,
  },
  'extract-pages': {
    title: 'Extract PDF pages',
    subtitle: 'Get a new document containing only the desired pages',
    buttonLabel: 'Upload PDF file',
    accept: '.pdf,application/pdf',
    multiple: false,
  },
  'delete-pages': {
    title: 'Delete PDF pages',
    subtitle: 'Remove unwanted pages from a PDF document',
    buttonLabel: 'Upload PDF file',
    accept: '.pdf,application/pdf',
    multiple: false,
  },
  compress: {
    title: 'Compress PDF with OCR',
    subtitle: 'Reduce PDF file size and optionally make scanned text searchable',
    buttonLabel: 'Upload PDF file',
    accept: '.pdf,application/pdf',
    multiple: false,
  },
  merge: {
    title: 'Merge PDF files',
    subtitle: 'Combine multiple PDFs in the order you want',
    buttonLabel: 'Upload PDF files',
    accept: '.pdf,application/pdf',
    multiple: true,
  },
  'image-to-pdf': {
    title: 'Images to PDF',
    subtitle: 'Convert JPG, PNG, and WebP images to PDF documents',
    buttonLabel: 'Upload Image files',
    accept: '.jpg,.jpeg,.png,.webp,.bmp,.gif,image/*',
    multiple: true,
  },
};

export const PdfToolsSuite: React.FC<PdfToolsSuiteProps> = ({
  toolId,
  onSwitchTool,
  onShowToast,
}) => {
  const meta = TOOL_META[toolId];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; status: string } | null>(null);
  const [outcome, setOutcome] = useState<ToolOutcome | null>(null);

  // Merge state
  const [mergeList, setMergeList] = useState<
    Array<{ id: string; name: string; bytes: Uint8Array; pageCount: number }>
  >([]);

  // Single PDF state (extract / delete / compress / pdf-to-word)
  const [singlePdf, setSinglePdf] = useState<{
    name: string;
    bytes: Uint8Array;
    pageCount: number;
    thumbs: Array<{ pageNumber: number; dataUrl: string }>;
  } | null>(null);

  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [rangeInput, setRangeInput] = useState('');

  // Compress + OCR options
  const [compressLevel, setCompressLevel] = useState<'basic' | 'recommended' | 'extreme'>('recommended');
  const [enableOcr, setEnableOcr] = useState(true);
  const [ocrLang, setOcrLang] = useState('eng');

  // PDF to Word options
  const [ocrFallback, setOcrFallback] = useState(true);

  // Word to PDF options
  const [wordFile, setWordFile] = useState<{ name: string; buffer: ArrayBuffer; size: number } | null>(null);
  const [wordPageSize, setWordPageSize] = useState<'original' | 'a4' | 'letter'>('original');

  // Image to PDF state
  const [imageList, setImageList] = useState<
    Array<{ id: string; name: string; dataUrl: string; size: number }>
  >([]);
  const [imgPageSize, setImgPageSize] = useState<'fit' | 'a4' | 'letter'>('a4');
  const [imgOrientation, setImgOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [imgMargin, setImgMargin] = useState<0 | 20 | 40>(20);

  const resetToolState = () => {
    if (outcome?.blobUrl) URL.revokeObjectURL(outcome.blobUrl);
    setOutcome(null);
    setProgress(null);
    setMergeList([]);
    setSinglePdf(null);
    setSelectedPages(new Set());
    setRangeInput('');
    setWordFile(null);
    setImageList([]);
  };

  // Auto-delete uploaded files & outputs after 30 minutes
  useEffect(() => {
    const hasData =
      !!outcome ||
      mergeList.length > 0 ||
      !!singlePdf ||
      !!wordFile ||
      imageList.length > 0;
    if (!hasData) return;
    const t = setTimeout(() => {
      resetToolState();
      onShowToast(`Files were automatically deleted after ${AUTO_DELETE_MINUTES} minutes for privacy.`);
    }, AUTO_DELETE_MS);
    return () => clearTimeout(t);
  }, [outcome, mergeList.length, singlePdf, wordFile, imageList.length]);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const rawArr = Array.from(files);
    const oversized = rawArr.filter((f) => f.size > MAX_FILE_SIZE_BYTES);
    if (oversized.length > 0) {
      onShowToast(`"${oversized[0].name}" exceeds the ${MAX_FILE_SIZE_MB} MB limit (max ${MAX_FILE_SIZE_MB} MB per file).`);
      return;
    }
    const arr = rawArr;

    try {
      if (toolId === 'merge') {
        setBusy(true);
        const added: typeof mergeList = [];
        for (const f of arr) {
          if (!f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf') continue;
          const bytes = new Uint8Array(await f.arrayBuffer());
          const info = await renderPdfThumbnails(bytes);
          added.push({
            id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: f.name,
            bytes,
            pageCount: info.pageCount,
          });
        }
        if (added.length === 0) {
          onShowToast('Please select valid PDF files.');
        } else {
          setMergeList((prev) => [...prev, ...added]);
        }
        setBusy(false);
        return;
      }

      if (toolId === 'image-to-pdf') {
        const added: typeof imageList = [];
        for (const f of arr) {
          const dataUrl = await new Promise<string>((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result as string);
            r.onerror = rej;
            r.readAsDataURL(f);
          });
          added.push({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: f.name,
            dataUrl,
            size: f.size,
          });
        }
        setImageList((prev) => [...prev, ...added]);
        return;
      }

      if (toolId === 'word-to-pdf') {
        const f = arr[0];
        if (!f.name.toLowerCase().endsWith('.docx')) {
          onShowToast('Please select a .docx Word file.');
          return;
        }
        const buffer = await f.arrayBuffer();
        setWordFile({ name: f.name, buffer, size: f.size });
        return;
      }

      // Single PDF tools: pdf-to-word, extract-pages, delete-pages, compress
      const f = arr[0];
      if (!f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf') {
        onShowToast('Please select a valid .pdf file.');
        return;
      }
      setBusy(true);
      setProgress({ pct: 15, status: `Loading ${f.name}...` });
      const bytes = new Uint8Array(await f.arrayBuffer());
      const info = await renderPdfThumbnails(bytes);
      setSinglePdf({
        name: f.name,
        bytes,
        pageCount: info.pageCount,
        thumbs: info.thumbs,
      });
      setSelectedPages(new Set());
      setRangeInput('');
      setProgress(null);
      setBusy(false);
    } catch (err) {
      console.error(err);
      setBusy(false);
      setProgress(null);
      onShowToast('Could not read the selected file. Please try another file.');
    }
  };

  const finishWithPdfResult = async (
    outBytes: Uint8Array,
    outName: string,
    extra?: { originalSizeBytes?: number; ocrText?: string }
  ) => {
    const loaded = await loadPdfDocument(outBytes);
    const blob = new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const blobUrl = URL.createObjectURL(blob);
    setOutcome({
      fileName: outName,
      blobUrl,
      fileSizeBytes: outBytes.byteLength,
      originalSizeBytes: extra?.originalSizeBytes,
      previewPages: loaded.pages,
      ocrText: extra?.ocrText,
    });
  };

  const runMerge = async () => {
    if (mergeList.length < 2) {
      onShowToast('Please add at least 2 PDF files to merge.');
      return;
    }
    setBusy(true);
    try {
      const out = await mergePdfFiles(mergeList, (pct, status) => setProgress({ pct, status }));
      await finishWithPdfResult(out, 'merged-document.pdf');
    } catch (err) {
      console.error(err);
      onShowToast('Failed to merge PDFs.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const runExtractOrDelete = async () => {
    if (!singlePdf) return;
    const total = singlePdf.pageCount;
    const chosen = Array.from(selectedPages).sort((a, b) => a - b);
    if (chosen.length === 0) {
      onShowToast(
        toolId === 'extract-pages'
          ? 'Select at least 1 page to extract.'
          : 'Select at least 1 page to remove.'
      );
      return;
    }
    let keepIndices: number[];
    if (toolId === 'extract-pages') {
      keepIndices = chosen;
    } else {
      keepIndices = [];
      for (let i = 0; i < total; i++) {
        if (!selectedPages.has(i)) keepIndices.push(i);
      }
      if (keepIndices.length === 0) {
        onShowToast('You cannot remove all pages from the PDF.');
        return;
      }
    }

    setBusy(true);
    setProgress({ pct: 50, status: 'Processing pages...' });
    try {
      const out = await extractPdfPages(singlePdf.bytes, keepIndices);
      const base = singlePdf.name.replace(/\.pdf$/i, '');
      const suffix = toolId === 'extract-pages' ? 'extracted' : 'updated';
      await finishWithPdfResult(out, `${base}-${suffix}.pdf`);
    } catch (err) {
      console.error(err);
      onShowToast('Failed to process PDF pages.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const runCompressWithOcr = async () => {
    if (!singlePdf) return;
    const presets = {
      basic: { jpegQuality: 0.82, renderScale: 1.7 },
      recommended: { jpegQuality: 0.62, renderScale: 1.3 },
      extreme: { jpegQuality: 0.42, renderScale: 1.0 },
    };
    const cfg = presets[compressLevel];
    setBusy(true);
    try {
      const res = await compressPdfWithOcr(singlePdf.bytes, {
        jpegQuality: cfg.jpegQuality,
        renderScale: cfg.renderScale,
        enableOcr,
        ocrLang,
        onProgress: (pct, status) => setProgress({ pct, status }),
      });
      const base = singlePdf.name.replace(/\.pdf$/i, '');
      await finishWithPdfResult(res.pdfBytes, `${base}-compressed${enableOcr ? '-ocr' : ''}.pdf`, {
        originalSizeBytes: singlePdf.bytes.byteLength,
        ocrText: res.ocrText,
      });
    } catch (err) {
      console.error(err);
      onShowToast('Failed to compress PDF.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const runImagesToPdf = async () => {
    if (imageList.length === 0) return;
    setBusy(true);
    try {
      const out = await imagesToPdf(
        imageList,
        { pageSize: imgPageSize, orientation: imgOrientation, marginPt: imgMargin },
        (pct, status) => setProgress({ pct, status })
      );
      await finishWithPdfResult(out, 'images-to-pdf.pdf');
    } catch (err) {
      console.error(err);
      onShowToast('Failed to convert images to PDF.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const runPdfToWord = async () => {
    if (!singlePdf) return;
    setBusy(true);
    try {
      const res = await pdfToWordDocx(singlePdf.bytes, {
        useOcrFallback: ocrFallback,
        onProgress: (pct, status) => setProgress({ pct, status }),
      });
      const blobUrl = URL.createObjectURL(res.docxBlob);
      const base = singlePdf.name.replace(/\.pdf$/i, '');
      setOutcome({
        fileName: `${base}.docx`,
        blobUrl,
        fileSizeBytes: res.docxBlob.size,
        docxPreviewLines: res.previewLines,
        isDocx: true,
      });
    } catch (err) {
      console.error(err);
      onShowToast('Failed to convert PDF to Word.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const runWordToPdf = async () => {
    if (!wordFile) return;
    setBusy(true);
    try {
      const res = await wordToPdfBytes(wordFile.buffer, {
        pageSize: wordPageSize,
        onProgress: (pct, status) => setProgress({ pct, status }),
      });
      const base = wordFile.name.replace(/\.docx$/i, '');
      await finishWithPdfResult(res.pdfBytes, `${base}.pdf`);
    } catch (err) {
      console.error(err);
      onShowToast('Failed to convert Word (.docx) to PDF.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const syncSelectionText = (nextSet: Set<number>) => {
    const arr = Array.from(nextSet)
      .sort((a, b) => a - b)
      .map((n) => n + 1);
    setRangeInput(arr.join(', '));
  };

  const toggleThumbPage = (idxZero: number) => {
    const next = new Set(selectedPages);
    if (next.has(idxZero)) next.delete(idxZero);
    else next.add(idxZero);
    setSelectedPages(next);
    syncSelectionText(next);
  };

  const moveItem = <T,>(arr: T[], from: number, to: number): T[] => {
    if (to < 0 || to >= arr.length) return arr;
    const copy = [...arr];
    const [picked] = copy.splice(from, 1);
    copy.splice(to, 0, picked);
    return copy;
  };

  const hasWorkspaceInput =
    (toolId === 'merge' && mergeList.length > 0) ||
    (toolId === 'image-to-pdf' && imageList.length > 0) ||
    (toolId === 'word-to-pdf' && !!wordFile) ||
    (!!singlePdf && (toolId === 'extract-pages' || toolId === 'delete-pages' || toolId === 'compress' || toolId === 'pdf-to-word'));

  /* ==================== RESULT SCREEN ==================== */
  if (outcome) {
    const savedPct =
      outcome.originalSizeBytes && outcome.originalSizeBytes > 0
        ? Math.round(((outcome.originalSizeBytes - outcome.fileSizeBytes) / outcome.originalSizeBytes) * 100)
        : null;

    return (
      <div className="results-overlay" style={{ position: 'relative', minHeight: 'calc(100vh - 64px)' }}>
        <div className="results-heading">
          <IconCheckCircle size={30} />
          <span>Your document is ready</span>
        </div>

        <div className="results-card-shell">
          <div className="results-main-pane">
            <div className="results-download-top">
              <div className="results-filename-row">
                <IconPdfFile size={17} />
                <strong>{outcome.fileName}</strong>
                <span style={{ color: '#777', fontSize: 13 }}>
                  ({formatBytes(outcome.fileSizeBytes)}
                  {savedPct !== null &&
                    (savedPct >= 0
                      ? ` — ${savedPct}% smaller than ${formatBytes(outcome.originalSizeBytes!)}`
                      : ` — ${formatBytes(outcome.originalSizeBytes!)} original`)})
                </span>
              </div>

              <div className="results-action-row">
                <a
                  href={outcome.blobUrl}
                  download={outcome.fileName}
                  className="results-download-btn"
                  style={{ borderRadius: 4, textDecoration: 'none', padding: '0 26px' }}
                >
                  <IconDownload size={18} />
                  <span>Download</span>
                </a>
              </div>
            </div>

            {outcome.previewPages && outcome.previewPages.length > 0 && (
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
                {outcome.previewPages.map((pg, idx) => (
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
                        alt={`Page ${idx + 1}`}
                        style={{ width: '100%', height: '100%', display: 'block' }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            {outcome.isDocx && outcome.docxPreviewLines && (
              <div style={{ padding: 24, maxHeight: 460, overflowY: 'auto', background: '#ffffff' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: '#888', marginBottom: 10 }}>
                  EXTRACTED WORD DOCUMENT PREVIEW
                </div>
                {outcome.docxPreviewLines.slice(0, 80).map((ln, idx) => (
                  <p key={idx} style={{ margin: '0 0 8px', fontSize: 14, color: '#222' }}>
                    {ln}
                  </p>
                ))}
              </div>
            )}

            {outcome.ocrText && (
              <div style={{ padding: 18, borderTop: '1px solid #eeeeee', background: '#fafafa' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13, color: '#555' }}>OCR Searchable Text Layer</strong>
                  <button
                    type="button"
                    className="btn-sejda-green-outline"
                    style={{ padding: '3px 10px', fontSize: 12 }}
                    onClick={() => {
                      navigator.clipboard?.writeText(outcome.ocrText || '');
                      onShowToast('OCR text copied to clipboard');
                    }}
                  >
                    Copy OCR text
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={5}
                  value={outcome.ocrText}
                  style={{ width: '100%', padding: 8, fontSize: 12.5, border: '1px solid #ddd', borderRadius: 4 }}
                />
              </div>
            )}
          </div>

          <aside className="results-sidebar">
            <div className="results-sidebar-title">MORE FREE UNLIMITED TOOLS</div>
            {(
              [
                { id: 'edit', name: 'PDF Editor' },
                { id: 'pdf-to-word', name: 'PDF to Word' },
                { id: 'word-to-pdf', name: 'Word to PDF' },
                { id: 'merge', name: 'Merge PDF' },
                { id: 'extract-pages', name: 'Extract Pages' },
                { id: 'delete-pages', name: 'Delete Pages' },
                { id: 'compress', name: 'Compress + OCR' },
                { id: 'image-to-pdf', name: 'Images to PDF' },
              ] as Array<{ id: ActiveToolId; name: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                className="results-tool-link"
                style={{ width: '100%' }}
                onClick={() => {
                  resetToolState();
                  onSwitchTool(t.id);
                }}
              >
                <span>{t.name}</span>
                <span style={{ color: '#bbbbbb' }}>&rsaquo;</span>
              </button>
            ))}

            <div style={{ marginTop: 14 }}>
              <button type="button" className="results-mint-action" onClick={resetToolState}>
                <span>Start over</span>
                <span>↺</span>
              </button>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* ==================== LANDING UPLOAD VIEW (BEFORE FILES SELECTED) ==================== */
  if (!hasWorkspaceInput) {
    return (
      <div>
        <section className="sejda-hero">
          <h1>
            {meta.title}
            <span className="beta">FREE</span>
          </h1>
          <div className="h2-lookalike">{meta.subtitle}</div>
        </section>

        <div className="upload-wave-wrapper">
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
              handleFilesSelected(e.dataTransfer.files);
            }}
          >
            <div className="upload-split-group">
              <button
                type="button"
                className="upload-main-btn"
                style={{ borderRadius: 4, minWidth: 268 }}
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
              >
                <IconPdfFile size={22} />
                <span>{busy ? 'Loading...' : meta.buttonLabel}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={meta.accept}
                multiple={meta.multiple}
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="upload-limits-note">
              <div>{SITE_CONFIG.privacyLine1}</div>
              <div>{SITE_CONFIG.privacyLine2}</div>
            </div>
          </div>

          <svg className="upload-wave-bottom" viewBox="0 0 1200 46" preserveAspectRatio="none">
            <path d="M0,12 C320,48 880,-10 1200,20 L1200,46 L0,46 Z" fill="#FBFBFB" />
            <path d="M0,18 C340,48 880,-2 1200,26 L1200,46 L0,46 Z" fill="#FFFFFF" />
          </svg>
        </div>

        <div className="offline-banner">
          <span className="offline-pill-wrap">
            <span className="offline-badge">{SITE_CONFIG.unlimitedBadge}</span>
            <span>{SITE_CONFIG.unlimitedBannerText}</span>
          </span>
        </div>
      </div>
    );
  }

  /* ==================== ACTIVE TOOL WORKSPACE ==================== */
  return (
    <div className="editor-workspace" style={{ paddingTop: 24 }}>
      <div style={{ maxWidth: 980, margin: '0 auto', background: '#ffffff', borderRadius: 8, padding: 26, boxShadow: '0 2px 12px rgba(0,0,0,0.08)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, borderBottom: '1px solid #eee', paddingBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 22, color: '#333' }}>{meta.title}</h2>
            <div style={{ fontSize: 13.5, color: '#888' }}>{meta.subtitle}</div>
          </div>
          <button type="button" className="btn-sejda-green-outline" onClick={resetToolState} disabled={busy}>
            Start over
          </button>
        </div>

        {/* MERGE PDF WORKSPACE */}
        {toolId === 'merge' && (
          <div>
            <div style={{ marginBottom: 14, display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="btn-sejda-green-outline"
                onClick={() => fileInputRef.current?.click()}
              >
                + Add more PDF files
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
            <div style={{ border: '1px solid #e5e5e5', borderRadius: 6, marginBottom: 20 }}>
              {mergeList.map((item, idx) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderBottom: idx < mergeList.length - 1 ? '1px solid #f0f0f0' : 'none',
                  }}
                >
                  <div>
                    <strong>{idx + 1}. {item.name}</strong>{' '}
                    <span style={{ color: '#888', fontSize: 13 }}>
                      ({item.pageCount} page{item.pageCount === 1 ? '' : 's'} · {formatBytes(item.bytes.byteLength)})
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn-sejda-green-outline"
                      style={{ padding: '3px 9px' }}
                      onClick={() => setMergeList((prev) => moveItem(prev, idx, idx - 1))}
                      disabled={idx === 0}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn-sejda-green-outline"
                      style={{ padding: '3px 9px' }}
                      onClick={() => setMergeList((prev) => moveItem(prev, idx, idx + 1))}
                      disabled={idx === mergeList.length - 1}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      style={{ background: 'none', border: 'none', color: '#d32f2f', cursor: 'pointer', padding: '0 6px' }}
                      onClick={() => setMergeList((prev) => prev.filter((x) => x.id !== item.id))}
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="btn-sejda-green" style={{ fontSize: 16, padding: '10px 26px' }} onClick={runMerge} disabled={busy}>
              Merge PDF files &rsaquo;
            </button>
          </div>
        )}

        {/* EXTRACT / DELETE PAGES WORKSPACE */}
        {(toolId === 'extract-pages' || toolId === 'delete-pages') && singlePdf && (
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 18 }}>
              <input
                type="text"
                placeholder={
                  toolId === 'extract-pages'
                    ? 'Pages to extract (e.g. 1, 3-5)'
                    : 'Pages to delete (e.g. 2, 4-6)'
                }
                value={rangeInput}
                onChange={(e) => {
                  setRangeInput(e.target.value);
                  const parsed = parsePageRanges(e.target.value, singlePdf.pageCount);
                  setSelectedPages(new Set(parsed));
                }}
                style={{ flex: 1, minWidth: 240, padding: '8px 12px', border: '1px solid #d5d5d5', borderRadius: 4, fontSize: 14 }}
              />
              <button
                type="button"
                className="btn-sejda-green-outline"
                onClick={() => {
                  const s = new Set(Array.from({ length: singlePdf.pageCount }, (_, i) => i));
                  setSelectedPages(s);
                  syncSelectionText(s);
                }}
              >
                All
              </button>
              <button
                type="button"
                className="btn-sejda-green-outline"
                onClick={() => {
                  const s = new Set(Array.from({ length: singlePdf.pageCount }, (_, i) => i).filter((i) => i % 2 === 0));
                  setSelectedPages(s);
                  syncSelectionText(s);
                }}
              >
                Odd
              </button>
              <button
                type="button"
                className="btn-sejda-green-outline"
                onClick={() => {
                  const s = new Set(Array.from({ length: singlePdf.pageCount }, (_, i) => i).filter((i) => i % 2 === 1));
                  setSelectedPages(s);
                  syncSelectionText(s);
                }}
              >
                Even
              </button>
              <button
                type="button"
                className="btn-sejda-green-outline"
                onClick={() => {
                  setSelectedPages(new Set());
                  setRangeInput('');
                }}
              >
                Clear
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: 16, marginBottom: 22 }}>
              {singlePdf.thumbs.map((th, idx) => {
                const active = selectedPages.has(idx);
                const borderCol = active ? (toolId === 'delete-pages' ? '#e53935' : '#00bb88') : '#dddddd';
                return (
                  <div
                    key={th.pageNumber}
                    onClick={() => toggleThumbPage(idx)}
                    style={{
                      border: `2px solid ${borderCol}`,
                      borderRadius: 6,
                      padding: 6,
                      cursor: 'pointer',
                      textAlign: 'center',
                      position: 'relative',
                      background: active ? (toolId === 'delete-pages' ? '#fff5f5' : '#f2fbf8') : '#ffffff',
                      opacity: active && toolId === 'delete-pages' ? 0.65 : 1,
                    }}
                  >
                    <img src={th.dataUrl} alt={`Page ${th.pageNumber}`} style={{ width: '100%', display: 'block', border: '1px solid #eee' }} />
                    <div style={{ marginTop: 6, fontSize: 13, fontWeight: 600, color: '#444' }}>
                      Page {th.pageNumber}{' '}
                      {active && (
                        <span style={{ color: toolId === 'delete-pages' ? '#d32f2f' : '#00bb88' }}>
                          {toolId === 'delete-pages' ? '✕' : '✓'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button type="button" className="btn-sejda-green" style={{ fontSize: 16, padding: '10px 26px' }} onClick={runExtractOrDelete} disabled={busy}>
              {toolId === 'extract-pages' ? 'Extract pages ›' : 'Delete selected pages ›'}
            </button>
          </div>
        )}

        {/* COMPRESS PDF + OCR WORKSPACE */}
        {toolId === 'compress' && singlePdf && (
          <div>
            <div style={{ marginBottom: 16, padding: '10px 14px', background: '#f7f9fa', borderRadius: 6, fontSize: 14 }}>
              <strong>{singlePdf.name}</strong> · {singlePdf.pageCount} pages · Original size:{' '}
              <strong>{formatBytes(singlePdf.bytes.byteLength)}</strong>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 18 }}>
              {(
                [
                  { key: 'basic', title: 'Basic (High Quality)', desc: 'Slight compression, sharp text & images' },
                  { key: 'recommended', title: 'Recommended', desc: 'Great balance of small size & clarity' },
                  { key: 'extreme', title: 'Extreme Compression', desc: 'Smallest file size for email & web' },
                ] as const
              ).map((opt) => (
                <div
                  key={opt.key}
                  onClick={() => setCompressLevel(opt.key)}
                  style={{
                    border: compressLevel === opt.key ? '2px solid #00bb88' : '1px solid #dddddd',
                    background: compressLevel === opt.key ? '#f2fbf8' : '#ffffff',
                    borderRadius: 6,
                    padding: 14,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{opt.title}</div>
                  <div style={{ fontSize: 12.5, color: '#666' }}>{opt.desc}</div>
                </div>
              ))}
            </div>

            <div style={{ padding: 14, border: '1px solid #e5e5e5', borderRadius: 6, marginBottom: 20 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={enableOcr} onChange={(e) => setEnableOcr(e.target.checked)} />
                <span>Enable OCR (Embed searchable text layer into compressed PDF)</span>
              </label>

              {enableOcr && (
                <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 13.5, color: '#555' }}>OCR Language:</span>
                  <select
                    value={ocrLang}
                    onChange={(e) => setOcrLang(e.target.value)}
                    style={{ padding: '5px 10px', border: '1px solid #ccc', borderRadius: 4 }}
                  >
                    <option value="eng">English (eng)</option>
                    <option value="ara">Arabic (ara)</option>
                    <option value="urd">Urdu (urd)</option>
                    <option value="hin">Hindi (hin)</option>
                    <option value="spa">Spanish (spa)</option>
                    <option value="fra">French (fra)</option>
                    <option value="deu">German (deu)</option>
                  </select>
                </div>
              )}
            </div>

            <button type="button" className="btn-sejda-green" style={{ fontSize: 16, padding: '10px 26px' }} onClick={runCompressWithOcr} disabled={busy}>
              Compress PDF {enableOcr ? 'with OCR ' : ''}&rsaquo;
            </button>
          </div>
        )}

        {/* IMAGE TO PDF WORKSPACE */}
        {toolId === 'image-to-pdf' && (
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 16 }}>
              <button type="button" className="btn-sejda-green-outline" onClick={() => fileInputRef.current?.click()}>
                + Add more images (JPG, PNG, WebP)
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.bmp,.gif,image/*"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />

              <select value={imgPageSize} onChange={(e) => setImgPageSize(e.target.value as 'fit' | 'a4' | 'letter')} style={{ padding: '6px 10px', border: '1px solid #ccc', borderRadius: 4 }}>
                <option value="a4">Page size: A4</option>
                <option value="letter">Page size: US Letter</option>
                <option value="fit">Page size: Fit to image</option>
              </select>

              <select value={imgOrientation} onChange={(e) => setImgOrientation(e.target.value as 'portrait' | 'landscape')} style={{ padding: '6px 10px', border: '1px solid #ccc', borderRadius: 4 }}>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>

              <select value={imgMargin} onChange={(e) => setImgMargin(Number(e.target.value) as 0 | 20 | 40)} style={{ padding: '6px 10px', border: '1px solid #ccc', borderRadius: 4 }}>
                <option value={0}>Margin: None</option>
                <option value={20}>Margin: Small</option>
                <option value={40}>Margin: Large</option>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))', gap: 14, marginBottom: 20 }}>
              {imageList.map((img, idx) => (
                <div key={img.id} style={{ border: '1px solid #e0e0e0', borderRadius: 6, padding: 8, textAlign: 'center' }}>
                  <img src={img.dataUrl} alt={img.name} style={{ width: '100%', height: 120, objectFit: 'contain', background: '#f9f9f9' }} />
                  <div style={{ fontSize: 12.5, margin: '6px 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {idx + 1}. {img.name}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
                    <button type="button" className="btn-sejda-green-outline" style={{ padding: '2px 7px', fontSize: 12 }} onClick={() => setImageList((p) => moveItem(p, idx, idx - 1))} disabled={idx === 0}>←</button>
                    <button type="button" className="btn-sejda-green-outline" style={{ padding: '2px 7px', fontSize: 12 }} onClick={() => setImageList((p) => moveItem(p, idx, idx + 1))} disabled={idx === imageList.length - 1}>→</button>
                    <button type="button" style={{ background: 'none', border: 'none', color: '#d32f2f', cursor: 'pointer' }} onClick={() => setImageList((p) => p.filter((x) => x.id !== img.id))}>✕</button>
                  </div>
                </div>
              ))}
            </div>

            <button type="button" className="btn-sejda-green" style={{ fontSize: 16, padding: '10px 26px' }} onClick={runImagesToPdf} disabled={busy}>
              Convert {imageList.length} image(s) to PDF &rsaquo;
            </button>
          </div>
        )}

        {/* PDF TO WORD WORKSPACE */}
        {toolId === 'pdf-to-word' && singlePdf && (
          <div>
            <div style={{ marginBottom: 16, padding: '10px 14px', background: '#f7f9fa', borderRadius: 6, fontSize: 14 }}>
              <strong>{singlePdf.name}</strong> · {singlePdf.pageCount} pages · {formatBytes(singlePdf.bytes.byteLength)}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20, cursor: 'pointer' }}>
              <input type="checkbox" checked={ocrFallback} onChange={(e) => setOcrFallback(e.target.checked)} />
              <span>Use OCR automatically if any page is a scanned image</span>
            </label>
            <button type="button" className="btn-sejda-green" style={{ fontSize: 16, padding: '10px 26px' }} onClick={runPdfToWord} disabled={busy}>
              Convert PDF to Word (.docx) &rsaquo;
            </button>
          </div>
        )}

        {/* WORD TO PDF WORKSPACE */}
        {toolId === 'word-to-pdf' && wordFile && (
          <div>
            <div style={{ marginBottom: 16, padding: '10px 14px', background: '#f7f9fa', borderRadius: 6, fontSize: 14 }}>
              <strong>{wordFile.name}</strong> · {formatBytes(wordFile.size)}
            </div>
            <div style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>Output PDF Page Size:</span>
              <select value={wordPageSize} onChange={(e) => setWordPageSize(e.target.value as 'original' | 'a4' | 'letter')} style={{ padding: '6px 10px', border: '1px solid #ccc', borderRadius: 4 }}>
                <option value="original">Original Word Size &amp; Margins</option>
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
              </select>
            </div>
            <button type="button" className="btn-sejda-green" style={{ fontSize: 16, padding: '10px 26px' }} onClick={runWordToPdf} disabled={busy}>
              Convert Word to PDF &rsaquo;
            </button>
          </div>
        )}

        {/* Progress Bar */}
        {progress && (
          <div style={{ marginTop: 20 }}>
            <div style={{ fontSize: 13.5, color: '#555', marginBottom: 6 }}>
              {progress.status} ({progress.pct}%)
            </div>
            <div style={{ width: '100%', height: 8, background: '#eeeeee', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ width: `${progress.pct}%`, height: '100%', background: '#00bb88', transition: 'width 0.2s' }} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
