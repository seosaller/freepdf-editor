import React, { useEffect, useRef, useState } from 'react';
import { ActiveToolId } from '../types';
import { AUTO_DELETE_MINUTES, AUTO_DELETE_MS, MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB, SITE_CONFIG } from '../config/site';
import {
  GifPreviewMeta,
  SignatureInkMode,
  inspectGifFile,
  removeGifBackground,
  removeImageBlur,
  removeSignatureBackground,
} from '../utils/imageBgEngine';
import { IconCheckCircle, IconDownload } from './SejdaIcons';

export type ImageBgToolId = 'signature-bg-remover' | 'blur-remover' | 'gif-bg-remover';

interface ImageToolsSuiteProps {
  toolId: ImageBgToolId;
  onSwitchTool: (tool: ActiveToolId) => void;
  onShowToast: (msg: string) => void;
}

const IMAGE_TOOL_META: Record<
  ImageBgToolId,
  { title: string; subtitle: string; buttonLabel: string; accept: string; badge: string }
> = {
  'signature-bg-remover': {
    title: 'Signature Background Remover',
    subtitle: 'Make scanned or photographed signatures transparent cleanly in one click — ready for PDF signing',
    buttonLabel: 'Upload Signature Image',
    accept: '.png,.jpg,.jpeg,.webp,.bmp,image/*',
    badge: 'PNG Transparent',
  },
  'blur-remover': {
    title: 'Blur Remover',
    subtitle: 'De-blur and sharpen out-of-focus photos, documents, and text with edge-preserving clarity',
    buttonLabel: 'Upload Blurry Image',
    accept: '.png,.jpg,.jpeg,.webp,.bmp,image/*',
    badge: 'Sharp HD',
  },
  'gif-bg-remover': {
    title: 'GIF Background Remover',
    subtitle: 'Remove solid or colored backgrounds from every frame of an animated GIF while keeping animation',
    buttonLabel: 'Upload Animated GIF',
    accept: '.gif,image/gif',
    badge: 'Animated Transparent GIF',
  },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ImageToolsSuite: React.FC<ImageToolsSuiteProps> = ({
  toolId,
  onSwitchTool,
  onShowToast,
}) => {
  const meta = IMAGE_TOOL_META[toolId];
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; status: string } | null>(null);

  // Uploaded file state
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    dataUrl: string;
    buffer: ArrayBuffer;
  } | null>(null);
  const [gifMeta, setGifMeta] = useState<GifPreviewMeta | null>(null);

  // Output state
  const [output, setOutput] = useState<{
    fileName: string;
    url: string;
    size: number;
    width: number;
    height: number;
    frameCount?: number;
  } | null>(null);

  // Signature BG Remover options
  const [sigSensitivity, setSigSensitivity] = useState(44);
  const [sigSmoothness, setSigSmoothness] = useState(5);
  const [sigInkMode, setSigInkMode] = useState<SignatureInkMode>('original');
  const [sigAutoCrop, setSigAutoCrop] = useState(true);

  // Blur Remover options
  const [blurStrength, setBlurStrength] = useState(65);
  const [blurRadius, setBlurRadius] = useState(2.2);
  const [blurDenoise, setBlurDenoise] = useState(25);
  const [blurClarity, setBlurClarity] = useState(22);

  // GIF BG Remover options
  const [gifBgHex, setGifBgHex] = useState('#FFFFFF');
  const [gifTolerance, setGifTolerance] = useState(38);
  const [gifEdgeOnly, setGifEdgeOnly] = useState(true);
  const [gifFeather, setGifFeather] = useState(true);

  const resetAll = () => {
    if (output?.url) URL.revokeObjectURL(output.url);
    setOutput(null);
    setSourceFile(null);
    setGifMeta(null);
    setProgress(null);
  };

  // Auto-delete files after 30 minutes
  useEffect(() => {
    if (!sourceFile && !output) return;
    const t = setTimeout(() => {
      if (output?.url) URL.revokeObjectURL(output.url);
      setOutput(null);
      setSourceFile(null);
      setGifMeta(null);
      setProgress(null);
      onShowToast(`Files were automatically deleted after ${AUTO_DELETE_MINUTES} minutes for privacy.`);
    }, AUTO_DELETE_MS);
    return () => clearTimeout(t);
  }, [sourceFile, output, onShowToast]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const f = fileList[0];
    if (f.size > MAX_FILE_SIZE_BYTES) {
      onShowToast(`File exceeds the ${MAX_FILE_SIZE_MB} MB limit.`);
      return;
    }
    if (toolId === 'gif-bg-remover' && !f.name.toLowerCase().endsWith('.gif') && f.type !== 'image/gif') {
      onShowToast('Please upload a .gif animated image file.');
      return;
    }

    setBusy(true);
    setProgress({ pct: 10, status: `Loading ${f.name}...` });
    try {
      const buffer = await f.arrayBuffer();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(f);
      });

      if (output?.url) URL.revokeObjectURL(output.url);
      setOutput(null);
      setSourceFile({ name: f.name, size: f.size, dataUrl, buffer });

      if (toolId === 'gif-bg-remover') {
        const gm = await inspectGifFile(buffer);
        setGifMeta(gm);
        setGifBgHex(gm.detectedBgHex);
      } else {
        setGifMeta(null);
      }
      setProgress(null);
    } catch (err) {
      console.error(err);
      onShowToast('Could not open this image file.');
      setProgress(null);
    } finally {
      setBusy(false);
    }
  };

  const runProcess = async () => {
    if (!sourceFile) return;
    setBusy(true);
    try {
      const baseName = sourceFile.name.replace(/\.[^.]+$/, '');
      if (toolId === 'signature-bg-remover') {
        const res = await removeSignatureBackground(sourceFile.dataUrl, {
          sensitivity: sigSensitivity,
          smoothness: sigSmoothness,
          inkMode: sigInkMode,
          autoCrop: sigAutoCrop,
          onProgress: (pct, status) => setProgress({ pct, status }),
        });
        if (output?.url) URL.revokeObjectURL(output.url);
        setOutput({
          fileName: `${baseName}_transparent.png`,
          url: res.previewUrl,
          size: res.blob.size,
          width: res.width,
          height: res.height,
        });
      } else if (toolId === 'blur-remover') {
        const res = await removeImageBlur(sourceFile.dataUrl, {
          strength: blurStrength,
          blurRadius,
          denoise: blurDenoise,
          clarity: blurClarity,
          onProgress: (pct, status) => setProgress({ pct, status }),
        });
        if (output?.url) URL.revokeObjectURL(output.url);
        setOutput({
          fileName: `${baseName}_sharpened.png`,
          url: res.previewUrl,
          size: res.blob.size,
          width: res.width,
          height: res.height,
        });
      } else if (toolId === 'gif-bg-remover') {
        const res = await removeGifBackground(sourceFile.buffer, {
          targetHex: gifBgHex,
          tolerance: gifTolerance,
          edgeConnectedOnly: gifEdgeOnly,
          featherEdges: gifFeather,
          onProgress: (pct, status) => setProgress({ pct, status }),
        });
        if (output?.url) URL.revokeObjectURL(output.url);
        setOutput({
          fileName: `${baseName}_nobg.gif`,
          url: res.previewUrl,
          size: res.blob.size,
          width: res.width,
          height: res.height,
          frameCount: res.frameCount,
        });
      }
    } catch (err) {
      console.error(err);
      onShowToast('Processing failed. Please adjust settings or try another file.');
    } finally {
      setBusy(false);
    }
  };

  const handleGifPickPixel = (e: React.MouseEvent<HTMLImageElement>) => {
    if (toolId !== 'gif-bg-remover' || !gifMeta) return;
    const imgEl = e.currentTarget;
    const rect = imgEl.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));

    const probe = new Image();
    probe.onload = () => {
      const c = document.createElement('canvas');
      c.width = probe.width;
      c.height = probe.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(probe, 0, 0);
      const px = Math.min(c.width - 1, Math.floor(rx * c.width));
      const py = Math.min(c.height - 1, Math.floor(ry * c.height));
      const d = ctx.getImageData(px, py, 1, 1).data;
      const hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
      setGifBgHex(hex);
      onShowToast(`Selected GIF background color ${hex}`);
    };
    probe.src = gifMeta.firstFrameDataUrl;
  };

  const checkerboardBg: React.CSSProperties = {
    backgroundImage:
      'linear-gradient(45deg, #e3e6ea 25%, transparent 25%), linear-gradient(-45deg, #e3e6ea 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e3e6ea 75%), linear-gradient(-45deg, transparent 75%, #e3e6ea 75%)',
    backgroundSize: '18px 18px',
    backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0',
    backgroundColor: '#ffffff',
  };

  return (
    <div>
      <section className="sejda-hero">
        <h1>
          {meta.title}
          <span className="beta">FREE</span>
        </h1>
        <div className="h2-lookalike">{meta.subtitle}</div>
      </section>

      {!sourceFile ? (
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
              handleFiles(e.dataTransfer.files);
            }}
          >
            <div className="upload-split-group">
              <button
                type="button"
                className="upload-main-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                style={{ borderRadius: 6 }}
              >
                <span>{busy ? 'Loading...' : meta.buttonLabel}</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept={meta.accept}
              style={{ display: 'none' }}
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = '';
              }}
            />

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
      ) : (
        <div style={{ maxWidth: 1040, margin: '10px auto 50px', padding: '0 20px' }}>
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e6ea',
              borderRadius: 10,
              padding: 24,
              boxShadow: '0 4px 18px rgba(0,0,0,0.06)',
            }}
          >
            {/* File header bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
                paddingBottom: 16,
                borderBottom: '1px solid #eef0f3',
                marginBottom: 20,
              }}
            >
              <div>
                <div style={{ fontSize: 17, fontWeight: 600, color: '#222' }}>{sourceFile.name}</div>
                <div style={{ fontSize: 13.5, color: '#777' }}>
                  Original size: {formatBytes(sourceFile.size)}
                  {gifMeta ? ` · ${gifMeta.width}×${gifMeta.height} · ${gifMeta.frameCount} frames` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn-sejda-outline" onClick={() => fileInputRef.current?.click()}>
                  Replace file
                </button>
                <button type="button" className="btn-sejda-outline" onClick={resetAll}>
                  Start over
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={meta.accept}
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Tool-specific controls */}
            {toolId === 'signature-bg-remover' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 16,
                  background: '#f8fafc',
                  padding: 16,
                  borderRadius: 8,
                  marginBottom: 20,
                }}
              >
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>
                    Background Sensitivity: <strong>{sigSensitivity}%</strong>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={sigSensitivity}
                    onChange={(e) => setSigSensitivity(Number(e.target.value))}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>
                    Edge Smoothness: <strong>{sigSmoothness}</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={15}
                    value={sigSmoothness}
                    onChange={(e) => setSigSmoothness(Number(e.target.value))}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>Signature Ink Output:</span>
                  <select
                    value={sigInkMode}
                    onChange={(e) => setSigInkMode(e.target.value as SignatureInkMode)}
                    style={{ padding: '7px 10px', border: '1px solid #cfd8dc', borderRadius: 5 }}
                  >
                    <option value="original">Keep Original Pen Color</option>
                    <option value="pure-black">Pure Black Ink (#0C0C0E)</option>
                    <option value="navy-blue">Official Blue Pen (#0E3484)</option>
                    <option value="deep-contrast">Deep Enhanced Contrast</option>
                  </select>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={sigAutoCrop}
                    onChange={(e) => setSigAutoCrop(e.target.checked)}
                  />
                  <span>Auto-crop tight around signature</span>
                </label>
              </div>
            )}

            {toolId === 'blur-remover' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 16,
                  background: '#f8fafc',
                  padding: 16,
                  borderRadius: 8,
                  marginBottom: 20,
                }}
              >
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>
                    De-Blur Strength: <strong>{blurStrength}%</strong>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={blurStrength}
                    onChange={(e) => setBlurStrength(Number(e.target.value))}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>
                    Blur Radius: <strong>{blurRadius.toFixed(1)}px</strong>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={0.2}
                    value={blurRadius}
                    onChange={(e) => setBlurRadius(Number(e.target.value))}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>
                    Noise Reduction: <strong>{blurDenoise}%</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={blurDenoise}
                    onChange={(e) => setBlurDenoise(Number(e.target.value))}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>
                    Edge Clarity Boost: <strong>{blurClarity}%</strong>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    value={blurClarity}
                    onChange={(e) => setBlurClarity(Number(e.target.value))}
                  />
                </label>
              </div>
            )}

            {toolId === 'gif-bg-remover' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 16,
                  background: '#f8fafc',
                  padding: 16,
                  borderRadius: 8,
                  marginBottom: 20,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>Background Color (or click Original GIF):</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="color"
                      value={gifBgHex}
                      onChange={(e) => setGifBgHex(e.target.value.toUpperCase())}
                      style={{ width: 38, height: 34, padding: 2, border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}
                    />
                    <input
                      type="text"
                      value={gifBgHex}
                      onChange={(e) => setGifBgHex(e.target.value)}
                      style={{ width: 92, padding: '6px 8px', border: '1px solid #ccc', borderRadius: 4, fontSize: 13.5 }}
                    />
                    <button
                      type="button"
                      className="btn-sejda-outline"
                      style={{ padding: '5px 8px', fontSize: 12 }}
                      onClick={() => gifMeta && setGifBgHex(gifMeta.detectedBgHex)}
                    >
                      Auto
                    </button>
                  </div>
                </div>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
                  <span>
                    Color Tolerance: <strong>{gifTolerance}</strong>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={110}
                    value={gifTolerance}
                    onChange={(e) => setGifTolerance(Number(e.target.value))}
                  />
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={gifEdgeOnly}
                    onChange={(e) => setGifEdgeOnly(e.target.checked)}
                  />
                  <span>Outer background only (protect inner details)</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={gifFeather}
                    onChange={(e) => setGifFeather(e.target.checked)}
                  />
                  <span>Clean edge color halo</span>
                </label>
              </div>
            )}

            {/* Process action */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
              <button
                type="button"
                className="btn-sejda-green"
                style={{ fontSize: 17, padding: '11px 28px', fontWeight: 600 }}
                onClick={runProcess}
                disabled={busy}
              >
                {busy
                  ? 'Processing...'
                  : toolId === 'signature-bg-remover'
                  ? 'Remove Signature Background ›'
                  : toolId === 'blur-remover'
                  ? 'Remove Blur & Sharpen ›'
                  : 'Remove GIF Background ›'}
              </button>

              {output && (
                <a
                  href={output.url}
                  download={output.fileName}
                  className="btn-sejda-green"
                  style={{
                    fontSize: 16,
                    padding: '11px 24px',
                    fontWeight: 600,
                    background: '#0282e5',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    textDecoration: 'none',
                  }}
                >
                  <IconDownload size={17} />
                  <span>Download {toolId === 'gif-bg-remover' ? 'GIF' : 'PNG'}</span>
                </a>
              )}
            </div>

            {progress && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 13.5, color: '#555', marginBottom: 6 }}>
                  {progress.status} ({progress.pct}%)
                </div>
                <div style={{ width: '100%', height: 8, background: '#eeeeee', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{ width: `${progress.pct}%`, height: '100%', background: '#00bb88', transition: 'width 0.2s' }} />
                </div>
              </div>
            )}

            {/* Before & After Comparison */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: output ? 'repeat(auto-fit, minmax(300px, 1fr))' : '1fr',
                gap: 18,
              }}
            >
              <div style={{ border: '1px solid #e0e4e8', borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ padding: '8px 14px', background: '#f5f7f9', fontSize: 13, fontWeight: 600, color: '#555' }}>
                  ORIGINAL {toolId === 'gif-bg-remover' ? '(Click any pixel to pick BG color)' : ''}
                </div>
                <div
                  style={{
                    padding: 18,
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    minHeight: 240,
                    background: '#fafafa',
                  }}
                >
                  <img
                    src={sourceFile.dataUrl}
                    alt="Original preview"
                    onClick={handleGifPickPixel}
                    style={{
                      maxWidth: '100%',
                      maxHeight: 360,
                      objectFit: 'contain',
                      cursor: toolId === 'gif-bg-remover' ? 'crosshair' : 'default',
                    }}
                  />
                </div>
              </div>

              {output && (
                <div style={{ border: '1px solid #b5ebd9', borderRadius: 8, overflow: 'hidden' }}>
                  <div
                    style={{
                      padding: '8px 14px',
                      background: '#e7f8f2',
                      fontSize: 13,
                      fontWeight: 600,
                      color: '#008963',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <IconCheckCircle size={15} />
                      RESULT · {meta.badge}
                    </span>
                    <span>
                      {output.width}×{output.height}
                      {output.frameCount ? ` · ${output.frameCount} frames` : ''} · {formatBytes(output.size)}
                    </span>
                  </div>
                  <div
                    style={{
                      padding: 18,
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      minHeight: 240,
                      ...(toolId === 'blur-remover' ? { background: '#fafafa' } : checkerboardBg),
                    }}
                  >
                    <img
                      src={output.url}
                      alt="Processed output"
                      style={{ maxWidth: '100%', maxHeight: 360, objectFit: 'contain' }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick switch footer strip */}
      <div style={{ maxWidth: 960, margin: '0 auto 50px', padding: '0 20px', textAlign: 'center' }}>
        <div style={{ fontSize: 13, color: '#888', marginBottom: 10, textTransform: 'uppercase', fontWeight: 600 }}>
          More Free BG &amp; Image Tools
        </div>
        <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          {(
            [
              { id: 'signature-bg-remover', label: 'Signature Background Remover' },
              { id: 'blur-remover', label: 'Blur Remover' },
              { id: 'gif-bg-remover', label: 'GIF Background Remover' },
              { id: 'image-to-pdf', label: 'Image to PDF' },
              { id: 'edit', label: 'PDF Editor' },
            ] as Array<{ id: ActiveToolId; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              className="btn-sejda-outline"
              style={{
                borderColor: t.id === toolId ? '#00bb88' : undefined,
                color: t.id === toolId ? '#00bb88' : undefined,
                fontWeight: t.id === toolId ? 600 : 500,
              }}
              onClick={() => onSwitchTool(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
