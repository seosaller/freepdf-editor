import React, { useState, useEffect } from 'react';
import { ActiveToolId, AttachmentItem, EditorElement, FontOption, PdfPageData, SavedAsset } from './types';
import { AUTO_DELETE_MINUTES, AUTO_DELETE_MS, MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB, SITE_CONFIG } from './config/site';
import { createBlankPdfPage, exportEditedPdf, loadPdfDocument } from './utils/pdfEngine';
import { createDefaultDraftStamp, createDefaultSampleSignature } from './utils/assets';
import { SejdaHeader } from './components/SejdaHeader';
import { UploadScreen } from './components/UploadScreen';
import { PdfEditorWorkspace } from './components/PdfEditorWorkspace';
import { PdfToolsSuite } from './components/PdfToolsSuite';
import { ImageToolsSuite } from './components/ImageToolsSuite';
import { ResultsScreen } from './components/ResultsScreen';
import { WebUrlModal } from './components/Modals';

const HASH_TO_TOOL: Record<string, ActiveToolId> = {
  '#/pdf-editor': 'edit',
  '#/pdf-to-word': 'pdf-to-word',
  '#/word-to-pdf': 'word-to-pdf',
  '#/extract-pages': 'extract-pages',
  '#/delete-pages': 'delete-pages',
  '#/compress-pdf': 'compress',
  '#/merge-pdf': 'merge',
  '#/image-to-pdf': 'image-to-pdf',
  '#/signature-bg-remover': 'signature-bg-remover',
  '#/blur-remover': 'blur-remover',
  '#/gif-bg-remover': 'gif-bg-remover',
};

const TOOL_TO_HASH: Record<ActiveToolId, string> = {
  'edit': '#/pdf-editor',
  'pdf-to-word': '#/pdf-to-word',
  'word-to-pdf': '#/word-to-pdf',
  'extract-pages': '#/extract-pages',
  'delete-pages': '#/delete-pages',
  'compress': '#/compress-pdf',
  'merge': '#/merge-pdf',
  'image-to-pdf': '#/image-to-pdf',
  'signature-bg-remover': '#/signature-bg-remover',
  'blur-remover': '#/blur-remover',
  'gif-bg-remover': '#/gif-bg-remover',
};

export function App() {
  const [activeTool, setActiveTool] = useState<ActiveToolId>(() => {
    if (typeof window !== 'undefined' && HASH_TO_TOOL[window.location.hash]) {
      return HASH_TO_TOOL[window.location.hash];
    }
    return 'edit';
  });
  const [mode, setMode] = useState<'upload' | 'editor'>('upload');
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [fileName, setFileName] = useState('document.pdf');
  const [sourcePdfBytes, setSourcePdfBytes] = useState<Uint8Array | null>(null);
  const [pages, setPages] = useState<PdfPageData[]>([]);
  const [elements, setElements] = useState<EditorElement[]>([]);
  const [documentFonts, setDocumentFonts] = useState<FontOption[]>([]);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [stampsAndImages, setStampsAndImages] = useState<SavedAsset[]>(() => [createDefaultDraftStamp()]);
  const [signatures, setSignatures] = useState<SavedAsset[]>(() => [createDefaultSampleSignature()]);

  const [showUrlModal, setShowUrlModal] = useState(false);
  const [resultBlobUrl, setResultBlobUrl] = useState<string | null>(null);
  const [resultPreviewPages, setResultPreviewPages] = useState<PdfPageData[]>([]);
  const [savedFingerprint, setSavedFingerprint] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const currentEditFingerprint = JSON.stringify({
    elements,
    attachments,
    pages: pages.map((p) => ({ id: p.id, r: p.rotation })),
  });
  const hasUnsavedEdits = mode === 'editor' && currentEditFingerprint !== savedFingerprint;

  // Trigger browser native "Reload site? Changes you made may not be saved." dialog when leaving/reloading with unsaved edits
  useEffect(() => {
    if (!hasUnsavedEdits) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedEdits]);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    const onHash = () => {
      const mapped = HASH_TO_TOOL[window.location.hash];
      if (mapped) setActiveTool(mapped);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Auto-delete loaded file data & blob URLs after 30 minutes
  useEffect(() => {
    if (!sourcePdfBytes && pages.length === 0 && !resultBlobUrl) return;
    const timer = setTimeout(() => {
      if (resultBlobUrl) URL.revokeObjectURL(resultBlobUrl);
      setResultBlobUrl(null);
      setResultPreviewPages([]);
      setPages([]);
      setElements([]);
      setAttachments([]);
      setSourcePdfBytes(null);
      setMode('upload');
      showToast(`Files were automatically deleted after ${AUTO_DELETE_MINUTES} minutes for privacy.`);
    }, AUTO_DELETE_MS);
    return () => clearTimeout(timer);
  }, [sourcePdfBytes, pages.length, resultBlobUrl]);

  const handleSelectTool = (tool: ActiveToolId) => {
    if (hasUnsavedEdits && !window.confirm('Changes you made may not be saved. Leave editor?')) {
      return;
    }
    if (resultBlobUrl) URL.revokeObjectURL(resultBlobUrl);
    setResultBlobUrl(null);
    setActiveTool(tool);
    if (typeof window !== 'undefined') {
      window.location.hash = TOOL_TO_HASH[tool];
    }
    if (tool === 'edit') {
      setMode('upload');
    }
  };

  const openBytesInEditor = async (bytes: Uint8Array, name: string) => {
    setIsLoadingPdf(true);
    try {
      const loaded = await loadPdfDocument(bytes);
      setSourcePdfBytes(bytes);
      setFileName(name);
      setPages(loaded.pages);
      setDocumentFonts(loaded.documentFonts);
      setElements([]);
      setAttachments([]);
      setSavedFingerprint(
        JSON.stringify({
          elements: [],
          attachments: [],
          pages: loaded.pages.map((p) => ({ id: p.id, r: p.rotation })),
        })
      );
      setAttachments([]);
      setResultBlobUrl(null);
      setMode('editor');
    } catch (err) {
      console.error(err);
      showToast('Could not parse this PDF file. Please try another PDF.');
    } finally {
      setIsLoadingPdf(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      showToast(`File exceeds the ${MAX_FILE_SIZE_MB} MB limit. Please upload a file up to ${MAX_FILE_SIZE_MB} MB.`);
      return;
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    await openBytesInEditor(buf, file.name);
  };

  const handleStartBlank = () => {
    const blank = createBlankPdfPage();
    setSourcePdfBytes(null);
    setFileName('blank-document.pdf');
    setPages([blank]);
    setSavedFingerprint(
      JSON.stringify({
        elements: [],
        attachments: [],
        pages: [{ id: blank.id, r: blank.rotation }],
      })
    );
    setDocumentFonts([]);
    setElements([]);
    setAttachments([]);
    setResultBlobUrl(null);
    setMode('editor');
  };

  const handleLoadFromUrl = async (url: string) => {
    setIsLoadingPdf(true);
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const buf = new Uint8Array(await resp.arrayBuffer());
      const cleanName = url.split('/').pop()?.split('?')[0] || 'remote-document.pdf';
      await openBytesInEditor(buf, cleanName.endsWith('.pdf') ? cleanName : `${cleanName}.pdf`);
    } catch {
      setIsLoadingPdf(false);
      showToast('Remote URL blocked by CORS or unreachable. Please download and upload the PDF file directly.');
    }
  };

  const handleApplyChanges = async () => {
    setIsExporting(true);
    try {
      const outBytes = await exportEditedPdf({
        sourcePdfBytes,
        pages,
        elements,
        attachments,
      });
      if (resultBlobUrl) URL.revokeObjectURL(resultBlobUrl);
      const blob = new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const rendered = await loadPdfDocument(outBytes);
      setResultPreviewPages(rendered.pages);
      setSavedFingerprint(currentEditFingerprint);
      setResultBlobUrl(url);
    } catch (err) {
      console.error(err);
      showToast('Failed to export PDF. Please check your edits and try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleResetToUpload = () => {
    if (hasUnsavedEdits && !window.confirm('Changes you made may not be saved. Leave editor?')) {
      return;
    }
    if (resultBlobUrl) URL.revokeObjectURL(resultBlobUrl);
    setResultBlobUrl(null);
    setActiveTool('edit');
    setMode('upload');
    setPages([]);
    setSavedFingerprint('');
    setElements([]);
    setSourcePdfBytes(null);
  };

  return (
    <div>
      <SejdaHeader
        activeTool={activeTool}
        onSelectTool={handleSelectTool}
        onResetToUpload={handleResetToUpload}
        onShowToast={showToast}
      />

      {activeTool === 'signature-bg-remover' ||
      activeTool === 'blur-remover' ||
      activeTool === 'gif-bg-remover' ? (
        <ImageToolsSuite
          key={activeTool}
          toolId={activeTool}
          onSwitchTool={handleSelectTool}
          onShowToast={showToast}
        />
      ) : activeTool !== 'edit' ? (
        <PdfToolsSuite
          key={activeTool}
          toolId={activeTool}
          onSwitchTool={handleSelectTool}
          onShowToast={showToast}
        />
      ) : (
        <>
          {mode === 'editor' && (
            <section className="sejda-hero" style={{ paddingTop: 4, paddingBottom: 14 }}>
              <h1 style={{ marginTop: 4 }}>
                Online PDF editor<span className="beta">FREE</span>
              </h1>
              <div className="h2-lookalike" style={{ marginBottom: 12 }}>
                {SITE_CONFIG.tagline}
              </div>
            </section>
          )}

          {mode === 'upload' ? (
            <UploadScreen
              onUploadFile={handleUploadFile}
              onStartBlank={handleStartBlank}
              onOpenUrlModal={() => setShowUrlModal(true)}
              onSelectTool={handleSelectTool}
              onShowToast={showToast}
              isLoading={isLoadingPdf}
            />
          ) : (
            <PdfEditorWorkspace
              pages={pages}
              setPages={setPages}
              elements={elements}
              setElements={setElements}
              documentFonts={documentFonts}
              stampsAndImages={stampsAndImages}
              setStampsAndImages={setStampsAndImages}
              signatures={signatures}
              setSignatures={setSignatures}
              attachments={attachments}
              setAttachments={setAttachments}
              onApplyChanges={handleApplyChanges}
              isExporting={isExporting}
              onShowToast={showToast}
            />
          )}

          {showUrlModal && (
            <WebUrlModal onClose={() => setShowUrlModal(false)} onLoadUrl={handleLoadFromUrl} />
          )}

          {resultBlobUrl && (
            <ResultsScreen
              fileName={fileName}
              pdfBlobUrl={resultBlobUrl}
              previewPages={resultPreviewPages}
              onRenameFile={(n) => setFileName(n)}
              onBackToEditing={() => setResultBlobUrl(null)}
              onStartOver={handleResetToUpload}
              onSelectTool={handleSelectTool}
              onShowToast={showToast}
            />
          )}
        </>
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 74,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#222222',
            color: '#ffffff',
            padding: '9px 18px',
            borderRadius: 4,
            fontSize: 13.5,
            zIndex: 1100,
            boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
