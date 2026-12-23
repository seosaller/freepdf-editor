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
import {
  SampleAssetFile,
  generateBlurSamples,
  generateGifSamples,
  generateSignatureSamples,
} from '../utils/sampleExamples';
import { IconCheckCircle, IconDownload } from './SejdaIcons';

export type ImageBgToolId = 'signature-bg-remover' | 'blur-remover' | 'gif-bg-remover';

interface ImageToolsSuiteProps {
  toolId: ImageBgToolId;
  onSwitchTool: (tool: ActiveToolId) => void;
  onShowToast: (msg: string) => void;
}

const IMAGE_TOOL_META: Record<
  ImageBgToolId,
  { title: string; subtitle: string; buttonLabel: string; accept: string; badge: string; accent: string }
> = {
  'signature-bg-remover': {
    title: 'Signature Background Remover',
    subtitle: 'Extract handwritten pen signatures from paper or shadows into crisp transparent PNGs',
    buttonLabel: 'Upload Signature Image',
    accept: '.png,.jpg,.jpeg,.webp,.bmp,image/*',
    badge: 'Transparent PNG',
    accent: '#0282e5',
  },
  'blur-remover': {
    title: 'Blur Remover',
    subtitle: 'Recover crisp focus and readable text from blurry photos, documents, and scans',
    buttonLabel: 'Upload Blurry Image',
    accept: '.png,.jpg,.jpeg,.webp,.bmp,image/*',
    badge: 'Crisp HD PNG',
    accent: '#00bb88',
  },
  'gif-bg-remover': {
    title: 'GIF Background Remover',
    subtitle: 'Strip solid or colored backgrounds across every animated GIF frame in seconds',
    buttonLabel: 'Upload Animated GIF',
    accept: '.gif,image/gif',
    badge: 'Animated Transparent GIF',
    accent: '#7E57C2',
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
  const splitBoxRef = useRef<HTMLDivElement>(null);

  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; status: string } | null>(null);
  const [samples, setSamples] = useState<SampleAssetFile[]>([]);

  // Studio view states
  const [compareMode, setCompareMode] = useState<'split' | 'side'>('split');
  const [splitPct, setSplitPct] = useState(50);
  const [isSliding, setIsSliding] = useState(false);
  const [backdrop, setBackdrop] = useState<'checker' | 'light' | 'dark'>(
    toolId === 'blur-remover' ? 'light' : 'checker'
  );

  // Uploaded / Sample file state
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

  // Load real interactive examples for the active tool
  useEffect(() => {
    let active = true;
    const loadSamples = async () => {
      try {
        const list =
          toolId === 'signature-bg-remover'
            ? await generateSignatureSamples()
            : toolId === 'blur-remover'
            ? await generateBlurSamples()
            : await generateGifSamples();
        if (active) setSamples(list);
      } catch {
        // ignore if canvas unavailable
      }
    };
    loadSamples();
    return () => {
      active = false;
    };
  }, [toolId]);

  const resetAll = () => {
    if (output?.url) URL.revokeObjectURL(output.url);
    setOutput(null);
    setSourceFile(null);
    setGifMeta(null);
    setProgress(null);
  };

  // Auto-delete after 30 minutes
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

  const runProcessForSource = async (
    src: { name: string; size: number; dataUrl: string; buffer: ArrayBuffer },
    overrideGifHex?: string
  ) => {
    setBusy(true);
    try {
      const baseName = src.name.replace(/\.[^.]+$/, '');
      if (toolId === 'signature-bg-remover') {
        const res = await removeSignatureBackground(src.dataUrl, {
          sensitivity: sigSensitivity,
          smoothness: sigSmoothness,
          inkMode: sigInkMode,
          autoCrop: sigAutoCrop,
          onProgress: (pct, status) => setProgress({ pct, status }),
        });
        setOutput((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return {
            fileName: `${baseName}_transparent.png`,
            url: res.previewUrl,
            size: res.blob.size,
            width: res.width,
            height: res.height,
          };
        });
      } else if (toolId === 'blur-remover') {
        const res = await removeImageBlur(src.dataUrl, {
          strength: blurStrength,
          blurRadius,
          denoise: blurDenoise,
          clarity: blurClarity,
          onProgress: (pct, status) => setProgress({ pct, status }),
        });
        setOutput((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return {
            fileName: `${baseName}_sharpened.png`,
            url: res.previewUrl,
            size: res.blob.size,
            width: res.width,
            height: res.height,
          };
        });
      } else if (toolId === 'gif-bg-remover') {
        const res = await removeGifBackground(src.buffer, {
          targetHex: overrideGifHex || gifBgHex,
          tolerance: gifTolerance,
          edgeConnectedOnly: gifEdgeOnly,
          featherEdges: gifFeather,
          onProgress: (pct, status) => setProgress({ pct, status }),
        });
        setOutput((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return {
            fileName: `${baseName}_nobg.gif`,
            url: res.previewUrl,
            size: res.blob.size,
            width: res.width,
            height: res.height,
            frameCount: res.frameCount,
          };
        });
      }
      setSplitPct(50);
    } catch (err) {
      console.error(err);
      onShowToast('Processing failed. Please adjust settings or try another file.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSample = async (sample: SampleAssetFile) => {
    setBusy(true);
    setProgress({ pct: 15, status: `Loading example: ${sample.label}...` });
    try {
      const src = {
        name: sample.fileName,
        size: sample.buffer.byteLength,
        dataUrl: sample.dataUrl,
        buffer: sample.buffer,
      };
      setSourceFile(src);
      let detectedHex = gifBgHex;
      if (toolId === 'gif-bg-remover') {
        const gm = await inspectGifFile(sample.buffer);
        setGifMeta(gm);
        setGifBgHex(gm.detectedBgHex);
        detectedHex = gm.detectedBgHex;
      } else {
        setGifMeta(null);
      }
      await runProcessForSource(src, detectedHex);
    } catch (err) {
      console.error(err);
      onShowToast('Could not load example.');
      setBusy(false);
    }
  };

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

      const src = { name: f.name, size: f.size, dataUrl, buffer };
      if (output?.url) URL.revokeObjectURL(output.url);
      setOutput(null);
      setSourceFile(src);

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

  const updateSplitFromClientX = (clientX: number) => {
    if (!splitBoxRef.current) return;
    const rect = splitBoxRef.current.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPct(Math.max(4, Math.min(96, Math.round(pct))));
  };

  useEffect(() => {
    if (!isSliding) return;
    const onMove = (e: MouseEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setIsSliding(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isSliding]);

  const backdropStyle: React.CSSProperties =
    backdrop === 'dark'
      ? { backgroundColor: '#1e293b' }
      : backdrop === 'light'
      ? { backgroundColor: '#ffffff' }
      : {
          backgroundImage:
            'linear-gradient(45deg, #e5e7eb 25%, transparent 25%), linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e7eb 75%), linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)',
          backgroundSize: '20px 20px',
          backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
          backgroundColor: '#ffffff',
        };

  return (
    <div className="bg-studio-page">
      <section className="sejda-hero" style={{ paddingBottom: 14 }}>
        <div className="bg-studio-badge-row">
          <span className="bg-studio-pill">{meta.badge}</span>
          <span className="bg-studio-pill-muted">100% Free &amp; Unlimited · In-Browser Privacy</span>
        </div>
        <h1>
          {meta.title}
          <span className="beta">FREE</span>
        </h1>
        <div className="h2-lookalike">{meta.subtitle}</div>
      </section>

      {!sourceFile ? (
        <>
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

          {/* Interactive Real Sample Showcase */}
          {samples.length > 0 && (
            <section className="bg-samples-section">
              <div className="bg-samples-header">
                <span className="bg-samples-kicker">LIVE INTERACTIVE EXAMPLES</span>
                <span className="bg-samples-hint">Click any example below to test instant Before / After results</span>
              </div>
              <div className="bg-samples-grid">
                {samples.map((sm) => (
                  <button
                    key={sm.id}
                    type="button"
                    className="bg-sample-card"
                    onClick={() => handleLoadSample(sm)}
                    disabled={busy}
                  >
                    <div className="bg-sample-thumb-wrap">
                      <img src={sm.dataUrl} alt={sm.label} className="bg-sample-thumb" />
                    </div>
                    <div className="bg-sample-meta">
                      <div className="bg-sample-title">{sm.label}</div>
                      <div className="bg-sample-sub">{sm.subtitle}</div>
                      <span className="bg-sample-cta">Try this example ›</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="bg-studio-container">
          <div className="bg-studio-shell">
            {/* Top File & Example Switcher Bar */}
            <div className="bg-studio-topbar">
              <div>
                <div className="bg-studio-filename">{sourceFile.name}</div>
                <div className="bg-studio-filemeta">
                  {formatBytes(sourceFile.size)}
                  {gifMeta ? ` · ${gifMeta.width}×${gifMeta.height} · ${gifMeta.frameCount} frames` : ''}
                  {output ? ` → Output: ${formatBytes(output.size)}` : ''}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {samples.map((sm) => (
                  <button
                    key={sm.id}
                    type="button"
                    className="btn-sejda-outline"
                    style={{ fontSize: 12.5, padding: '5px 10px' }}
                    onClick={() => handleLoadSample(sm)}
                    disabled={busy}
                  >
                    Example: {sm.label}
                  </button>
                ))}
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

            {/* Main 2-Column Studio Grid */}
            <div className="bg-studio-grid">
              {/* Visual Preview Stage */}
              <div className="bg-preview-stage">
                <div className="bg-stage-controls">
                  <div className="bg-segmented">
                    {output && (
                      <>
                        <button
                          type="button"
                          className={`bg-seg-btn ${compareMode === 'split' ? 'active' : ''}`}
                          onClick={() => setCompareMode('split')}
                        >
                          Split Slider
                        </button>
                        <button
                          type="button"
                          className={`bg-seg-btn ${compareMode === 'side' ? 'active' : ''}`}
                          onClick={() => setCompareMode('side')}
                        >
                          Side-by-Side
                        </button>
                      </>
                    )}
                  </div>

                  {toolId !== 'blur-remover' && (
                    <div className="bg-segmented">
                      <button
                        type="button"
                        className={`bg-seg-btn ${backdrop === 'checker' ? 'active' : ''}`}
                        onClick={() => setBackdrop('checker')}
                      >
                        Transparent
                      </button>
                      <button
                        type="button"
                        className={`bg-seg-btn ${backdrop === 'light' ? 'active' : ''}`}
                        onClick={() => setBackdrop('light')}
                      >
                        White
                      </button>
                      <button
                        type="button"
                        className={`bg-seg-btn ${backdrop === 'dark' ? 'active' : ''}`}
                        onClick={() => setBackdrop('dark')}
                      >
                        Dark
                      </button>
                    </div>
                  )}
                </div>

                {!output ? (
                  <div className="bg-single-preview" style={{ background: '#f8fafc' }}>
                    <img
                      src={sourceFile.dataUrl}
                      alt="Original preview"
                      onClick={handleGifPickPixel}
                      style={{
                        maxWidth: '100%',
                        maxHeight: 420,
                        objectFit: 'contain',
                        cursor: toolId === 'gif-bg-remover' ? 'crosshair' : 'default',
                      }}
                    />
                    {toolId === 'gif-bg-remover' && (
                      <div className="bg-preview-hint">Tip: Click any background pixel to pick its exact color</div>
                    )}
                  </div>
                ) : compareMode === 'split' ? (
                  <div
                    ref={splitBoxRef}
                    className="bg-split-canvas"
                    style={toolId === 'blur-remover' ? { background: '#f8fafc' } : backdropStyle}
                    onMouseDown={(e) => {
                      setIsSliding(true);
                      updateSplitFromClientX(e.clientX);
                    }}
                  >
                    {/* Base: Processed output (revealed on right side) */}
                    <img src={output.url} alt="Processed result" className="bg-split-img" draggable={false} />

                    {/* Clipped overlay: Original (revealed on left side up to splitPct%) */}
                    <div
                      className="bg-split-before-wrap"
                      style={{
                        clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                        background: '#ffffff',
                      }}
                    >
                      <img src={sourceFile.dataUrl} alt="Original input" className="bg-split-img" draggable={false} />
                    </div>

                    {/* Vertical drag handle */}
                    <div className="bg-split-divider" style={{ left: `${splitPct}%` }}>
                      <div className="bg-split-knob">⇄</div>
                    </div>

                    <span className="bg-tag-pill bg-tag-left">BEFORE</span>
                    <span className="bg-tag-pill bg-tag-right">AFTER · {meta.badge}</span>
                  </div>
                ) : (
                  <div className="bg-side-grid">
                    <div className="bg-side-card">
                      <div className="bg-side-head">
                        <span>ORIGINAL</span>
                        {toolId === 'gif-bg-remover' && <span style={{ fontWeight: 400 }}>Click pixel to pick BG</span>}
                      </div>
                      <div className="bg-side-body" style={{ background: '#fafafa' }}>
                        <img
                          src={sourceFile.dataUrl}
                          alt="Original"
                          onClick={handleGifPickPixel}
                          style={{
                            maxWidth: '100%',
                            maxHeight: 340,
                            objectFit: 'contain',
                            cursor: toolId === 'gif-bg-remover' ? 'crosshair' : 'default',
                          }}
                        />
                      </div>
                    </div>
                    <div className="bg-side-card" style={{ borderColor: '#9be7cf' }}>
                      <div className="bg-side-head bg-side-head-ok">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <IconCheckCircle size={15} />
                          RESULT · {meta.badge}
                        </span>
                        <span>
                          {output.width}×{output.height}
                          {output.frameCount ? ` · ${output.frameCount}f` : ''}
                        </span>
                      </div>
                      <div
                        className="bg-side-body"
                        style={toolId === 'blur-remover' ? { background: '#fafafa' } : backdropStyle}
                      >
                        <img
                          src={output.url}
                          alt="Processed output"
                          style={{ maxWidth: '100%', maxHeight: 340, objectFit: 'contain' }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Controls Sidebar */}
              <div className="bg-controls-panel">
                <div className="bg-controls-title">Fine-Tune Settings</div>

                {toolId === 'signature-bg-remover' && (
                  <div className="bg-controls-stack">
                    <label className="bg-ctrl-field">
                      <div className="bg-ctrl-label-row">
                        <span>Background Sensitivity</span>
                        <span className="bg-ctrl-val">{sigSensitivity}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={90}
                        value={sigSensitivity}
                        onChange={(e) => setSigSensitivity(Number(e.target.value))}
                      />
                    </label>

                    <label className="bg-ctrl-field">
                      <div className="bg-ctrl-label-row">
                        <span>Edge Smoothness</span>
                        <span className="bg-ctrl-val">{sigSmoothness}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={15}
                        value={sigSmoothness}
                        onChange={(e) => setSigSmoothness(Number(e.target.value))}
                      />
                    </label>

                    <label className="bg-ctrl-field">
                      <span>Signature Ink Style</span>
                      <select
                        value={sigInkMode}
                        onChange={(e) => setSigInkMode(e.target.value as SignatureInkMode)}
                        className="bg-ctrl-select"
                      >
                        <option value="original">Keep Original Pen Color</option>
                        <option value="pure-black">Pure Black Ink (#0C0C0E)</option>
                        <option value="navy-blue">Official Blue Pen (#0E3484)</option>
                        <option value="deep-contrast">Deep Enhanced Contrast</option>
                      </select>
                    </label>

                    <label className="bg-ctrl-check">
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
                  <div className="bg-controls-stack">
                    <label className="bg-ctrl-field">
                      <div className="bg-ctrl-label-row">
                        <span>De-Blur Strength</span>
                        <span className="bg-ctrl-val">{blurStrength}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={blurStrength}
                        onChange={(e) => setBlurStrength(Number(e.target.value))}
                      />
                    </label>

                    <label className="bg-ctrl-field">
                      <div className="bg-ctrl-label-row">
                        <span>Blur Radius</span>
                        <span className="bg-ctrl-val">{blurRadius.toFixed(1)}px</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={5}
                        step={0.2}
                        value={blurRadius}
                        onChange={(e) => setBlurRadius(Number(e.target.value))}
                      />
                    </label>

                    <label className="bg-ctrl-field">
                      <div className="bg-ctrl-label-row">
                        <span>Noise Reduction</span>
                        <span className="bg-ctrl-val">{blurDenoise}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={blurDenoise}
                        onChange={(e) => setBlurDenoise(Number(e.target.value))}
                      />
                    </label>

                    <label className="bg-ctrl-field">
                      <div className="bg-ctrl-label-row">
                        <span>Edge Clarity Boost</span>
                        <span className="bg-ctrl-val">{blurClarity}%</span>
                      </div>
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
                  <div className="bg-controls-stack">
                    <div className="bg-ctrl-field">
                      <span>Background Color</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <input
                          type="color"
                          value={gifBgHex}
                          onChange={(e) => setGifBgHex(e.target.value.toUpperCase())}
                          style={{ width: 36, height: 34, padding: 2, border: '1px solid #cbd5e1', borderRadius: 5, cursor: 'pointer' }}
                        />
                        <input
                          type="text"
                          value={gifBgHex}
                          onChange={(e) => setGifBgHex(e.target.value)}
                          style={{ width: 84, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 5, fontSize: 13 }}
                        />
                        {gifMeta && (
                          <button
                            type="button"
                            className="btn-sejda-outline"
                            style={{ padding: '5px 8px', fontSize: 12 }}
                            onClick={() => setGifBgHex(gifMeta.detectedBgHex)}
                          >
                            Auto
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                        {[
                          { label: 'White', hex: '#FFFFFF' },
                          { label: 'Black', hex: '#000000' },
                          { label: 'Green', hex: '#00E676' },
                        ].map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() => setGifBgHex(sw.hex)}
                            className="btn-sejda-outline"
                            style={{ padding: '3px 8px', fontSize: 11.5 }}
                          >
                            {sw.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="bg-ctrl-field">
                      <div className="bg-ctrl-label-row">
                        <span>Color Tolerance</span>
                        <span className="bg-ctrl-val">{gifTolerance}</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={110}
                        value={gifTolerance}
                        onChange={(e) => setGifTolerance(Number(e.target.value))}
                      />
                    </label>

                    <label className="bg-ctrl-check">
                      <input
                        type="checkbox"
                        checked={gifEdgeOnly}
                        onChange={(e) => setGifEdgeOnly(e.target.checked)}
                      />
                      <span>Outer background only (protect inner details)</span>
                    </label>

                    <label className="bg-ctrl-check">
                      <input
                        type="checkbox"
                        checked={gifFeather}
                        onChange={(e) => setGifFeather(e.target.checked)}
                      />
                      <span>Clean edge color halo</span>
                    </label>
                  </div>
                )}

                <div className="bg-controls-actions">
                  <button
                    type="button"
                    className="btn-sejda-green"
                    style={{ width: '100%', fontSize: 16.5, padding: '12px 18px', fontWeight: 600 }}
                    onClick={() => sourceFile && runProcessForSource(sourceFile)}
                    disabled={busy}
                  >
                    {busy
                      ? 'Processing...'
                      : output
                      ? 'Apply Updated Settings ›'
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
                        width: '100%',
                        fontSize: 16,
                        padding: '12px 18px',
                        fontWeight: 600,
                        background: '#0282e5',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        textDecoration: 'none',
                        boxSizing: 'border-box',
                      }}
                    >
                      <IconDownload size={17} />
                      <span>Download {toolId === 'gif-bg-remover' ? 'Transparent GIF' : 'Result PNG'}</span>
                    </a>
                  )}
                </div>

                {progress && (
                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontSize: 12.5, color: '#555', marginBottom: 5 }}>
                      {progress.status} ({progress.pct}%)
                    </div>
                    <div style={{ width: '100%', height: 7, background: '#e5e7eb', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ width: `${progress.pct}%`, height: '100%', background: '#00bb88', transition: 'width 0.2s' }} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick switch footer strip */}
      <div style={{ maxWidth: 960, margin: '12px auto 54px', padding: '0 20px', textAlign: 'center' }}>
        <div style={{ fontSize: 13, color: '#888', marginBottom: 10, textTransform: 'uppercase', fontWeight: 600 }}>
          BG Remover &amp; Image Tools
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
