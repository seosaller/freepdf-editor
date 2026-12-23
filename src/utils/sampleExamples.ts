import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export interface SampleAssetFile {
  id: string;
  label: string;
  subtitle: string;
  fileName: string;
  mime: string;
  dataUrl: string;
  buffer: ArrayBuffer;
}

async function canvasToFileData(
  canvas: HTMLCanvasElement,
  mime: 'image/png' | 'image/jpeg' = 'image/png'
): Promise<{ dataUrl: string; buffer: ArrayBuffer }> {
  const dataUrl = canvas.toDataURL(mime, 0.92);
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { dataUrl, buffer: bytes.buffer };
}

function drawRealisticSignatureStrokes(
  ctx: CanvasRenderingContext2D,
  color: string,
  w: number,
  h: number
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // First sweeping initial loop
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, h * 0.72);
  ctx.bezierCurveTo(w * 0.08, h * 0.25, w * 0.30, h * 0.12, w * 0.24, h * 0.68);
  ctx.bezierCurveTo(w * 0.21, h * 0.85, w * 0.32, h * 0.42, w * 0.36, h * 0.56);
  ctx.bezierCurveTo(w * 0.39, h * 0.66, w * 0.42, h * 0.45, w * 0.45, h * 0.58);
  ctx.bezierCurveTo(w * 0.48, h * 0.69, w * 0.51, h * 0.22, w * 0.53, h * 0.62);
  ctx.bezierCurveTo(w * 0.56, h * 0.72, w * 0.60, h * 0.46, w * 0.64, h * 0.58);
  ctx.bezierCurveTo(w * 0.68, h * 0.70, w * 0.74, h * 0.42, w * 0.79, h * 0.55);
  ctx.bezierCurveTo(w * 0.83, h * 0.64, w * 0.86, h * 0.52, w * 0.89, h * 0.49);
  ctx.stroke();

  // Confident underline flourish
  ctx.lineWidth = 3.1;
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.81);
  ctx.quadraticCurveTo(w * 0.52, h * 0.71, w * 0.86, h * 0.77);
  ctx.stroke();

  ctx.restore();
}

export async function generateSignatureSamples(): Promise<SampleAssetFile[]> {
  // Sample 1: Blue ballpoint pen on shadowed off-white desk paper
  const c1 = document.createElement('canvas');
  c1.width = 560;
  c1.height = 240;
  const ctx1 = c1.getContext('2d')!;
  const grad = ctx1.createLinearGradient(0, 0, c1.width, c1.height);
  grad.addColorStop(0, '#F7F5EF');
  grad.addColorStop(0.6, '#EAE6DC');
  grad.addColorStop(1, '#CFC9BC');
  ctx1.fillStyle = grad;
  ctx1.fillRect(0, 0, c1.width, c1.height);
  drawRealisticSignatureStrokes(ctx1, '#153E90', c1.width, c1.height);
  const d1 = await canvasToFileData(c1, 'image/png');

  // Sample 2: Black ink on lined notebook paper
  const c2 = document.createElement('canvas');
  c2.width = 560;
  c2.height = 240;
  const ctx2 = c2.getContext('2d')!;
  ctx2.fillStyle = '#F9F8F3';
  ctx2.fillRect(0, 0, c2.width, c2.height);
  ctx2.strokeStyle = 'rgba(130, 175, 220, 0.42)';
  ctx2.lineWidth = 1.2;
  for (let y = 36; y < c2.height; y += 34) {
    ctx2.beginPath();
    ctx2.moveTo(0, y);
    ctx2.lineTo(c2.width, y);
    ctx2.stroke();
  }
  drawRealisticSignatureStrokes(ctx2, '#1A1C20', c2.width, c2.height);
  const d2 = await canvasToFileData(c2, 'image/png');

  return [
    {
      id: 'sig-shadowed',
      label: 'Blue Pen + Paper Shadow',
      subtitle: 'Phone photo on shaded paper',
      fileName: 'signature_shadowed_paper.png',
      mime: 'image/png',
      ...d1,
    },
    {
      id: 'sig-lined',
      label: 'Black Ink + Lined Sheet',
      subtitle: 'Scanned on notebook paper',
      fileName: 'signature_lined_notebook.png',
      mime: 'image/png',
      ...d2,
    },
  ];
}

export async function generateBlurSamples(): Promise<SampleAssetFile[]> {
  // Sample 1: Softly blurred invoice / receipt document
  const makeBlurryCanvas = (drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, blurPx: number) => {
    const src = document.createElement('canvas');
    src.width = 560;
    src.height = 320;
    const sCtx = src.getContext('2d')!;
    drawFn(sCtx, src.width, src.height);

    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const oCtx = out.getContext('2d')!;
    oCtx.fillStyle = '#FFFFFF';
    oCtx.fillRect(0, 0, out.width, out.height);
    oCtx.filter = `blur(${blurPx}px)`;
    oCtx.drawImage(src, 0, 0);
    oCtx.filter = 'none';
    return out;
  };

  const c1 = makeBlurryCanvas((ctx, w, h) => {
    ctx.fillStyle = '#F7F9FB';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.fillRect(28, 24, w - 56, h - 48);
    ctx.strokeRect(28, 24, w - 56, h - 48);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 28px Arial, sans-serif';
    ctx.fillText('INVOICE #4082', 52, 76);

    ctx.fillStyle = '#00BB88';
    ctx.fillRect(52, 92, 160, 4);

    ctx.fillStyle = '#334155';
    ctx.font = '600 18px Arial, sans-serif';
    ctx.fillText('Account ID: 08449231441', 52, 134);
    ctx.fillText('Due Date:   24-11-2026', 52, 168);

    ctx.fillStyle = '#DC2626';
    ctx.font = '700 24px Arial, sans-serif';
    ctx.fillText('Total Payable: Rs. 1,040', 52, 222);

    ctx.fillStyle = '#64748B';
    ctx.font = '400 14px Arial, sans-serif';
    ctx.fillText('Verified Digital Statement · FreePDF HD Sharpen Sample', 52, 264);
  }, 2.1);

  const c2 = makeBlurryCanvas((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#EEF4FF');
    g.addColorStop(1, '#DCE8FF');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Crisp geometric crest / product badge
    ctx.fillStyle = '#1E3A8A';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 14, 72, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - 14, 54, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#FACC15';
    ctx.font = '700 38px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('HD', w / 2, h / 2 - 2);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillText('SHARP FOCUS SAMPLE', w / 2, h - 42);
  }, 2.4);

  const d1 = await canvasToFileData(c1, 'image/png');
  const d2 = await canvasToFileData(c2, 'image/png');

  return [
    {
      id: 'blur-invoice',
      label: 'Blurry Invoice Text',
      subtitle: 'Recover readable text edges',
      fileName: 'blurry_invoice_sample.png',
      mime: 'image/png',
      ...d1,
    },
    {
      id: 'blur-badge',
      label: 'Out-of-Focus Badge',
      subtitle: 'Restore fine graphic detail',
      fileName: 'blurry_badge_sample.png',
      mime: 'image/png',
      ...d2,
    },
  ];
}

function buildAnimatedGifSample(
  bgColor: string,
  drawFrame: (ctx: CanvasRenderingContext2D, w: number, h: number, frameIdx: number, total: number) => void,
  frameCount = 8,
  delayMs = 90
): { dataUrl: string; buffer: ArrayBuffer } {
  const w = 260;
  const h = 180;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const enc = GIFEncoder();

  for (let f = 0; f < frameCount; f++) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);
    drawFrame(ctx, w, h, f, frameCount);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const palette = quantize(rgba, 128);
    const idx = applyPalette(rgba, palette);
    enc.writeFrame(idx, w, h, { palette, delay: delayMs, repeat: f === 0 ? 0 : undefined });
  }
  enc.finish();
  const bytes = enc.bytes();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  let bin = '';
  for (let i = 0; i < copy.length; i++) bin += String.fromCharCode(copy[i]);
  const dataUrl = `data:image/gif;base64,${btoa(bin)}`;
  return { dataUrl, buffer: copy.buffer };
}

export async function generateGifSamples(): Promise<SampleAssetFile[]> {
  // Sample 1: Animated bouncing emblem on clean #FFFFFF white background
  const g1 = buildAnimatedGifSample('#FFFFFF', (ctx, w, h, f, total) => {
    const t = (f / total) * Math.PI * 2;
    const cy = h / 2 + Math.sin(t) * 22;
    const cx = w / 2;

    ctx.fillStyle = '#0282E5';
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    ctx.fill();

    // White inner star (protected by "Outer background only" flood fill!)
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI) / 5 - Math.PI / 2 + t * 0.25;
      const rad = i % 2 === 0 ? 22 : 10;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  });

  // Sample 2: Animated rotating badge on Green Screen (#00E676)
  const g2 = buildAnimatedGifSample('#00E676', (ctx, w, h, f, total) => {
    const t = (f / total) * Math.PI * 2;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 0.88 + Math.sin(t) * 0.14;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(-56, -34, 112, 68, 16);
    ctx.fill();

    ctx.fillStyle = '#FACC15';
    ctx.font = '700 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LIVE', 0, 0);
    ctx.restore();
  });

  return [
    {
      id: 'gif-star',
      label: 'Bouncing Star (White BG)',
      subtitle: '8 frames · protects inner star',
      fileName: 'bouncing_star_white_bg.gif',
      mime: 'image/gif',
      ...g1,
    },
    {
      id: 'gif-greenscreen',
      label: 'Pulsing Badge (Green BG)',
      subtitle: '8 frames · green-screen removal',
      fileName: 'pulsing_badge_greenscreen.gif',
      mime: 'image/gif',
      ...g2,
    },
  ];
}
