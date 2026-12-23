import { parseGIF, decompressFrames } from 'gifuct-js';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export type SignatureInkMode = 'original' | 'pure-black' | 'navy-blue' | 'deep-contrast';

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image file.'));
    img.src = src;
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to encode PNG output.'));
    }, 'image/png');
  });
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const c = hex.replace('#', '').trim();
  if (c.length === 3) {
    return [
      parseInt(c[0] + c[0], 16) || 0,
      parseInt(c[1] + c[1], 16) || 0,
      parseInt(c[2] + c[2], 16) || 0,
    ];
  }
  return [
    parseInt(c.slice(0, 2), 16) || 0,
    parseInt(c.slice(2, 4), 16) || 0,
    parseInt(c.slice(4, 6), 16) || 0,
  ];
}

/* ==================== 1. SIGNATURE BACKGROUND REMOVER ==================== */
export async function removeSignatureBackground(
  dataUrl: string,
  options: {
    sensitivity: number; // 10..90 (default 42)
    smoothness: number; // 0..15 (default 5)
    inkMode: SignatureInkMode;
    autoCrop: boolean;
    onProgress?: (pct: number, status: string) => void;
  }
): Promise<{
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
}> {
  options.onProgress?.(15, 'Loading signature image...');
  const img = await loadImageElement(dataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sCtx = srcCanvas.getContext('2d')!;
  sCtx.fillStyle = '#FFFFFF';
  sCtx.fillRect(0, 0, w, h);
  sCtx.drawImage(img, 0, 0, w, h);

  const imgData = sCtx.getImageData(0, 0, w, h);
  const px = imgData.data;

  options.onProgress?.(40, 'Estimating paper lighting & removing background...');

  // Local 16x16 block-max paper illumination grid (removes shadows & uneven lighting)
  const blockSize = Math.max(12, Math.round(Math.min(w, h) / 24));
  const gw = Math.max(1, Math.ceil(w / blockSize));
  const gh = Math.max(1, Math.ceil(h / blockSize));
  const gridR = new Float32Array(gw * gh);
  const gridG = new Float32Array(gw * gh);
  const gridB = new Float32Array(gw * gh);

  for (let by = 0; by < gh; by++) {
    for (let bx = 0; bx < gw; bx++) {
      let maxLum = 0;
      let mr = 255;
      let mg = 255;
      let mb = 255;
      const y0 = by * blockSize;
      const y1 = Math.min(h, y0 + blockSize);
      const x0 = bx * blockSize;
      const x1 = Math.min(w, x0 + blockSize);
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const i = (y * w + x) * 4;
          const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          if (lum > maxLum) {
            maxLum = lum;
            mr = px[i];
            mg = px[i + 1];
            mb = px[i + 2];
          }
        }
      }
      const gi = by * gw + bx;
      gridR[gi] = mr;
      gridG[gi] = mg;
      gridB[gi] = mb;
    }
  }

  // Cutoff normalized from sensitivity (10..90 -> ink difference threshold 52..10)
  const cutoff = 56 - (options.sensitivity / 100) * 46;
  const ramp = Math.max(6, 12 + options.smoothness * 2.4);

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, (y / blockSize) - 0.5);
    const gy0 = Math.max(0, Math.floor(gy));
    const gy1 = Math.min(gh - 1, gy0 + 1);
    const ty = Math.max(0, gy - gy0);

    for (let x = 0; x < w; x++) {
      const gx = Math.min(gw - 1, (x / blockSize) - 0.5);
      const gx0 = Math.max(0, Math.floor(gx));
      const gx1 = Math.min(gw - 1, gx0 + 1);
      const tx = Math.max(0, gx - gx0);

      const i00 = gy0 * gw + gx0;
      const i10 = gy0 * gw + gx1;
      const i01 = gy1 * gw + gx0;
      const i11 = gy1 * gw + gx1;

      const bilerp = (arr: Float32Array) =>
        arr[i00] * (1 - tx) * (1 - ty) +
        arr[i10] * tx * (1 - ty) +
        arr[i01] * (1 - tx) * ty +
        arr[i11] * tx * ty;

      const pr = bilerp(gridR);
      const pg = bilerp(gridG);
      const pb = bilerp(gridB);

      const idx = (y * w + x) * 4;
      const r = px[idx];
      const g = px[idx + 1];
      const b = px[idx + 2];

      const paperLum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
      const curLum = 0.299 * r + 0.587 * g + 0.114 * b;
      const lumDiff = paperLum - curLum;
      const colorDist = Math.sqrt((pr - r) ** 2 + (pg - g) ** 2 + (pb - b) ** 2) * 0.65;
      const signal = Math.max(lumDiff, colorDist);

      if (signal <= cutoff) {
        px[idx + 3] = 0;
        continue;
      }

      const alphaNorm = Math.min(1, (signal - cutoff) / ramp);
      const alpha = Math.round(Math.pow(alphaNorm, 0.85) * 255);
      px[idx + 3] = alpha;

      if (options.inkMode === 'pure-black') {
        px[idx] = 12;
        px[idx + 1] = 12;
        px[idx + 2] = 14;
      } else if (options.inkMode === 'navy-blue') {
        px[idx] = 14;
        px[idx + 1] = 52;
        px[idx + 2] = 132;
      } else if (options.inkMode === 'deep-contrast') {
        const boost = Math.max(0, 1 - alphaNorm * 0.28);
        px[idx] = Math.round(r * boost * 0.72);
        px[idx + 1] = Math.round(g * boost * 0.72);
        px[idx + 2] = Math.round(b * boost * 0.72);
      }

      if (alpha > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  options.onProgress?.(82, 'Packaging transparent PNG signature...');
  sCtx.putImageData(imgData, 0, 0);

  let outCanvas = srcCanvas;
  if (options.autoCrop && maxX > minX && maxY > minY) {
    const pad = Math.max(10, Math.round(Math.min(w, h) * 0.03));
    const cx0 = Math.max(0, minX - pad);
    const cy0 = Math.max(0, minY - pad);
    const cw = Math.min(w - cx0, maxX - minX + 1 + pad * 2);
    const ch = Math.min(h - cy0, maxY - minY + 1 + pad * 2);
    const cropped = document.createElement('canvas');
    cropped.width = cw;
    cropped.height = ch;
    cropped.getContext('2d')!.drawImage(srcCanvas, cx0, cy0, cw, ch, 0, 0, cw, ch);
    outCanvas = cropped;
  }

  const blob = await canvasToPngBlob(outCanvas);
  const previewUrl = URL.createObjectURL(blob);
  options.onProgress?.(100, 'Done!');
  return { blob, previewUrl, width: outCanvas.width, height: outCanvas.height };
}

/* ==================== 2. BLUR REMOVER (EDGE-PRESERVING DE-BLUR & SHARPEN) ==================== */
function gaussianBlurSeparable(
  src: Float32Array,
  w: number,
  h: number,
  radius: number
): Float32Array {
  const r = Math.max(1, Math.min(6, Math.round(radius)));
  const sigma = Math.max(0.6, radius * 0.65);
  const kernel = new Float32Array(r * 2 + 1);
  let kSum = 0;
  for (let i = -r; i <= r; i++) {
    const val = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + r] = val;
    kSum += val;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= kSum;

  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);

  // Horizontal pass (3 channels RGB stored as flat w*h*3)
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let k = -r; k <= r; k++) {
        const sx = Math.min(w - 1, Math.max(0, x + k));
        const idx = (rowOff + sx) * 3;
        const wt = kernel[k + r];
        sr += src[idx] * wt;
        sg += src[idx + 1] * wt;
        sb += src[idx + 2] * wt;
      }
      const oIdx = (rowOff + x) * 3;
      tmp[oIdx] = sr;
      tmp[oIdx + 1] = sg;
      tmp[oIdx + 2] = sb;
    }
  }

  // Vertical pass
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let k = -r; k <= r; k++) {
        const sy = Math.min(h - 1, Math.max(0, y + k));
        const idx = (sy * w + x) * 3;
        const wt = kernel[k + r];
        sr += tmp[idx] * wt;
        sg += tmp[idx + 1] * wt;
        sb += tmp[idx + 2] * wt;
      }
      const oIdx = (y * w + x) * 3;
      out[oIdx] = sr;
      out[oIdx + 1] = sg;
      out[oIdx + 2] = sb;
    }
  }

  return out;
}

export async function removeImageBlur(
  dataUrl: string,
  options: {
    strength: number; // 10..100 (default 62)
    blurRadius: number; // 1..5 (default 2.2)
    denoise: number; // 0..100 (default 25)
    clarity: number; // 0..60 (default 20)
    onProgress?: (pct: number, status: string) => void;
  }
): Promise<{
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
}> {
  options.onProgress?.(12, 'Decoding photo for blur removal...');
  const img = await loadImageElement(dataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;
  const totalPx = w * h;

  const rgbWork = new Float32Array(totalPx * 3);
  for (let i = 0, j = 0; i < totalPx; i++, j += 3) {
    const p = i * 4;
    rgbWork[j] = px[p];
    rgbWork[j + 1] = px[p + 1];
    rgbWork[j + 2] = px[p + 2];
  }

  // Optional mild pre-denoise to avoid amplifying JPEG artifacts/grain
  options.onProgress?.(32, 'Suppressing grain & preserving edges...');
  let baseRgb = rgbWork;
  if (options.denoise > 5) {
    const smooth = gaussianBlurSeparable(rgbWork, w, h, 1);
    const denoiseBlend = Math.min(0.55, (options.denoise / 100) * 0.55);
    const cleaned = new Float32Array(rgbWork.length);
    for (let i = 0; i < rgbWork.length; i += 3) {
      const diff =
        Math.abs(rgbWork[i] - smooth[i]) +
        Math.abs(rgbWork[i + 1] - smooth[i + 1]) +
        Math.abs(rgbWork[i + 2] - smooth[i + 2]);
      // Only smooth flat/low-contrast noisy areas (< 36 sum diff); keep real edges crisp
      const wt = diff < 36 ? denoiseBlend : denoiseBlend * 0.15;
      cleaned[i] = rgbWork[i] * (1 - wt) + smooth[i] * wt;
      cleaned[i + 1] = rgbWork[i + 1] * (1 - wt) + smooth[i + 1] * wt;
      cleaned[i + 2] = rgbWork[i + 2] * (1 - wt) + smooth[i + 2] * wt;
    }
    baseRgb = cleaned;
  }

  // Pass 1: Luminance-domain edge-preserving deconvolution (avoids RGB channel color-fringe halos)
  options.onProgress?.(60, 'Recovering crisp edge focus & details...');
  const lumWork = new Float32Array(totalPx);
  for (let i = 0, j = 0; i < totalPx; i++, j += 3) {
    lumWork[i] = 0.299 * baseRgb[j] + 0.587 * baseRgb[j + 1] + 0.114 * baseRgb[j + 2];
  }

  const blurScalar = (src: Float32Array, radius: number): Float32Array => {
    const r = Math.max(1, Math.min(6, Math.round(radius)));
    const sigma = Math.max(0.6, radius * 0.65);
    const kernel = new Float32Array(r * 2 + 1);
    let kSum = 0;
    for (let i = -r; i <= r; i++) {
      const val = Math.exp(-(i * i) / (2 * sigma * sigma));
      kernel[i + r] = val;
      kSum += val;
    }
    for (let i = 0; i < kernel.length; i++) kernel[i] /= kSum;
    const tmp = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) {
          const sx = Math.min(w - 1, Math.max(0, x + k));
          s += src[rowOff + sx] * kernel[k + r];
        }
        tmp[rowOff + x] = s;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) {
          const sy = Math.min(h - 1, Math.max(0, y + k));
          s += tmp[sy * w + x] * kernel[k + r];
        }
        out[y * w + x] = s;
      }
    }
    return out;
  };

  const fineBlurY = blurScalar(lumWork, 1);
  const medBlurY = blurScalar(lumWork, options.blurRadius);
  const fineAmount = 0.55 + (options.strength / 100) * 1.35;
  const medAmount = 0.3 + (options.strength / 100) * 0.95;
  const clarityAmount = (options.clarity / 100) * 0.45;
  const wideBlurY = clarityAmount > 0.02 ? blurScalar(lumWork, 5) : null;

  options.onProgress?.(85, 'Enhancing micro-contrast & encoding PNG...');
  for (let i = 0, j = 0; i < totalPx; i++, j += 3) {
    const p = i * 4;
    const y0 = lumWork[i];
    const dFine = y0 - fineBlurY[i];
    const dMed = y0 - medBlurY[i];
    const edgeMag = Math.abs(dFine) + Math.abs(dMed);
    const noiseGate = edgeMag < 2.2 ? 0.25 : 1;
    let deltaY = (dFine * fineAmount + dMed * medAmount) * noiseGate;
    if (wideBlurY) {
      deltaY += (y0 - wideBlurY[i]) * clarityAmount;
    }
    // Smooth halo limiter prevents ringing on high-contrast transitions
    deltaY = Math.max(-55, Math.min(55, deltaY));
    for (let c = 0; c < 3; c++) {
      px[p + c] = Math.max(0, Math.min(255, Math.round(baseRgb[j + c] + deltaY)));
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const blob = await canvasToPngBlob(canvas);
  const previewUrl = URL.createObjectURL(blob);
  options.onProgress?.(100, 'Done!');
  return { blob, previewUrl, width: w, height: h };
}

/* ==================== 3. ANIMATED GIF BACKGROUND REMOVER ==================== */
export interface GifPreviewMeta {
  width: number;
  height: number;
  frameCount: number;
  detectedBgHex: string;
  firstFrameDataUrl: string;
}

export async function inspectGifFile(arrayBuffer: ArrayBuffer): Promise<GifPreviewMeta> {
  const parsed = parseGIF(arrayBuffer);
  const frames = decompressFrames(parsed, true);
  if (!frames || frames.length === 0) {
    throw new Error('Could not decode any frames from this GIF.');
  }

  const w = parsed.lsd.width || frames[0].dims.width;
  const h = parsed.lsd.height || frames[0].dims.height;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const f0 = frames[0];
  const patchCanvas = document.createElement('canvas');
  patchCanvas.width = f0.dims.width;
  patchCanvas.height = f0.dims.height;
  const pCtx = patchCanvas.getContext('2d')!;
  const imgData = pCtx.createImageData(f0.dims.width, f0.dims.height);
  imgData.data.set(f0.patch);
  pCtx.putImageData(imgData, 0, 0);
  ctx.drawImage(patchCanvas, f0.dims.left, f0.dims.top);

  // Sample border corners to suggest detected background color
  const fullData = ctx.getImageData(0, 0, w, h).data;
  const samples: Array<[number, number, number]> = [];
  const corners = [
    [1, 1],
    [w - 2, 1],
    [1, h - 2],
    [w - 2, h - 2],
    [Math.floor(w / 2), 1],
  ];
  for (const [cx, cy] of corners) {
    const x = Math.max(0, Math.min(w - 1, cx));
    const y = Math.max(0, Math.min(h - 1, cy));
    const idx = (y * w + x) * 4;
    if (fullData[idx + 3] > 200) {
      samples.push([fullData[idx], fullData[idx + 1], fullData[idx + 2]]);
    }
  }
  const [r, g, b] = samples[0] || [255, 255, 255];
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return {
    width: w,
    height: h,
    frameCount: frames.length,
    detectedBgHex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
    firstFrameDataUrl: canvas.toDataURL('image/png'),
  };
}

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

export async function removeGifBackground(
  arrayBuffer: ArrayBuffer,
  options: {
    targetHex: string;
    tolerance: number; // 5..120 (default 38)
    edgeConnectedOnly: boolean;
    featherEdges: boolean;
    onProgress?: (pct: number, status: string) => void;
  }
): Promise<{
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  frameCount: number;
}> {
  options.onProgress?.(8, 'Decoding animated GIF frames...');
  const parsed = parseGIF(arrayBuffer);
  const frames = decompressFrames(parsed, true);
  if (!frames || frames.length === 0) {
    throw new Error('Could not decode GIF frames.');
  }

  const w = parsed.lsd.width || frames[0].dims.width;
  const h = parsed.lsd.height || frames[0].dims.height;
  const [tr, tg, tb] = hexToRgbTuple(options.targetHex);
  const maxDist = options.tolerance * 2.2;

  const compCanvas = document.createElement('canvas');
  compCanvas.width = w;
  compCanvas.height = h;
  const compCtx = compCanvas.getContext('2d')!;

  const patchCanvas = document.createElement('canvas');
  const encoder = GIFEncoder();

  let prevSnapshot: ImageData | null = null;

  for (let fi = 0; fi < frames.length; fi++) {
    const f = frames[fi];
    options.onProgress?.(
      Math.round(12 + (fi / frames.length) * 82),
      `Removing background from frame ${fi + 1} of ${frames.length}...`
    );

    if (f.disposalType === 3) {
      prevSnapshot = compCtx.getImageData(0, 0, w, h);
    }

    // Paint frame patch onto composite canvas
    patchCanvas.width = f.dims.width;
    patchCanvas.height = f.dims.height;
    const pCtx = patchCanvas.getContext('2d')!;
    const pData = pCtx.createImageData(f.dims.width, f.dims.height);
    pData.data.set(f.patch);
    pCtx.putImageData(pData, 0, 0);
    compCtx.drawImage(patchCanvas, f.dims.left, f.dims.top);

    const frameImg = compCtx.getImageData(0, 0, w, h);
    const outBytes = new Uint8ClampedArray(frameImg.data);

    // Build background mask for this frame
    const removeMask = new Uint8Array(w * h);

    if (options.edgeConnectedOnly) {
      // Flood-fill BFS from image edges so interior highlights matching bg color stay intact
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const trySeed = (x: number, y: number) => {
        const p = y * w + x;
        if (visited[p]) return;
        const idx = p * 4;
        if (outBytes[idx + 3] < 20 || colorDist(outBytes[idx], outBytes[idx + 1], outBytes[idx + 2], tr, tg, tb) <= maxDist) {
          visited[p] = 1;
          removeMask[p] = 1;
          queue[tail++] = p;
        }
      };

      for (let x = 0; x < w; x++) {
        trySeed(x, 0);
        trySeed(x, h - 1);
      }
      for (let y = 0; y < h; y++) {
        trySeed(0, y);
        trySeed(w - 1, y);
      }

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur / w) | 0;
        const neighbors = [
          cx > 0 ? cur - 1 : -1,
          cx < w - 1 ? cur + 1 : -1,
          cy > 0 ? cur - w : -1,
          cy < h - 1 ? cur + w : -1,
        ];
        for (const nb of neighbors) {
          if (nb < 0 || visited[nb]) continue;
          visited[nb] = 1;
          const idx = nb * 4;
          if (
            outBytes[idx + 3] < 20 ||
            colorDist(outBytes[idx], outBytes[idx + 1], outBytes[idx + 2], tr, tg, tb) <= maxDist
          ) {
            removeMask[nb] = 1;
            queue[tail++] = nb;
          }
        }
      }
    } else {
      for (let p = 0; p < w * h; p++) {
        const idx = p * 4;
        if (
          outBytes[idx + 3] < 20 ||
          colorDist(outBytes[idx], outBytes[idx + 1], outBytes[idx + 2], tr, tg, tb) <= maxDist
        ) {
          removeMask[p] = 1;
        }
      }
    }

    // Apply transparency & optional edge halo cleanup
    for (let p = 0; p < w * h; p++) {
      const idx = p * 4;
      if (removeMask[p]) {
        outBytes[idx] = 0;
        outBytes[idx + 1] = 0;
        outBytes[idx + 2] = 0;
        outBytes[idx + 3] = 0;
      } else {
        if (options.featherEdges) {
          const x = p % w;
          const y = (p / w) | 0;
          const touchesRemoved =
            (x > 0 && removeMask[p - 1]) ||
            (x < w - 1 && removeMask[p + 1]) ||
            (y > 0 && removeMask[p - w]) ||
            (y < h - 1 && removeMask[p + w]);
          if (touchesRemoved) {
            const dist = colorDist(outBytes[idx], outBytes[idx + 1], outBytes[idx + 2], tr, tg, tb);
            if (dist <= maxDist * 1.45) {
              outBytes[idx] = 0;
              outBytes[idx + 1] = 0;
              outBytes[idx + 2] = 0;
              outBytes[idx + 3] = 0;
              continue;
            }
          }
        }
        outBytes[idx + 3] = 255;
      }
    }

    // Quantize with 1-bit transparency & encode transparent GIF frame
    const palette = quantize(outBytes, 256, {
      format: 'rgba4444',
      oneBitAlpha: true,
      clearAlpha: true,
    });
    let tIdx = palette.findIndex((c) => (c[3] ?? 255) === 0);
    if (tIdx === -1) {
      if (palette.length < 256) {
        palette.push([0, 0, 0, 0]);
        tIdx = palette.length - 1;
      } else {
        palette[0] = [0, 0, 0, 0];
        tIdx = 0;
      }
    }
    const indexed = applyPalette(outBytes, palette, 'rgba4444');
    // Ensure removed pixels map explicitly to transparentIndex
    for (let p = 0; p < w * h; p++) {
      if (outBytes[p * 4 + 3] === 0) indexed[p] = tIdx;
    }

    encoder.writeFrame(indexed, w, h, {
      palette,
      delay: Math.max(20, f.delay || 100),
      repeat: fi === 0 ? 0 : undefined,
      transparent: true,
      transparentIndex: tIdx,
      dispose: 2, // clear previous frame to transparent before drawing next
    });

    // Respect original GIF disposal rules on composite canvas for subsequent frame
    if (f.disposalType === 2) {
      compCtx.clearRect(f.dims.left, f.dims.top, f.dims.width, f.dims.height);
    } else if (f.disposalType === 3 && prevSnapshot) {
      compCtx.putImageData(prevSnapshot, 0, 0);
    }
  }

  encoder.finish();
  options.onProgress?.(98, 'Finalizing transparent animated GIF...');
  const rawBytes = encoder.bytes();
  const safeBytes = new Uint8Array(rawBytes.byteLength);
  safeBytes.set(rawBytes);
  const blob = new Blob([safeBytes.buffer], { type: 'image/gif' });
  const previewUrl = URL.createObjectURL(blob);
  options.onProgress?.(100, 'Done!');
  return { blob, previewUrl, width: w, height: h, frameCount: frames.length };
}
