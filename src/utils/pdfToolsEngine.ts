import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import { PDFDocument, PDFArray, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
} from 'docx';
import mammoth from 'mammoth/mammoth.browser.js';
import { createWorker } from 'tesseract.js';
import { loadPdfDocument, mapPdfFontToWordFont } from './pdfEngine';

export function parsePageRanges(input: string, totalPages: number): number[] {
  const result = new Set<number>();
  const parts = input
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-').map((s) => s.trim());
      const a = Math.max(1, parseInt(aStr, 10) || 1);
      const b = Math.min(totalPages, parseInt(bStr, 10) || totalPages);
      const start = Math.min(a, b);
      const end = Math.max(a, b);
      for (let p = start; p <= end; p++) {
        if (p >= 1 && p <= totalPages) result.add(p - 1);
      }
    } else {
      const n = parseInt(part, 10);
      if (Number.isFinite(n) && n >= 1 && n <= totalPages) {
        result.add(n - 1);
      }
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

export async function renderPdfThumbnails(bytes: Uint8Array): Promise<{
  pageCount: number;
  thumbs: Array<{ pageNumber: number; dataUrl: string; widthPt: number; heightPt: number }>;
}> {
  const copy = bytes.slice();
  const pdf = await pdfjsLib.getDocument({ data: copy }).promise;
  const thumbs: Array<{ pageNumber: number; dataUrl: string; widthPt: number; heightPt: number }> = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp1 = page.getViewport({ scale: 1 });
    const thumbScale = Math.min(0.45, 220 / Math.max(1, vp1.width));
    const vpThumb = page.getViewport({ scale: thumbScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vpThumb.width));
    canvas.height = Math.max(1, Math.floor(vpThumb.height));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vpThumb, canvas }).promise;
    thumbs.push({
      pageNumber: i,
      dataUrl: canvas.toDataURL('image/jpeg', 0.8),
      widthPt: vp1.width,
      heightPt: vp1.height,
    });
  }

  return { pageCount: pdf.numPages, thumbs };
}

/* ==================== 1. MERGE PDF ==================== */
export async function mergePdfFiles(
  files: Array<{ name: string; bytes: Uint8Array }>,
  onProgress?: (pct: number, status: string) => void
): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    onProgress?.(Math.round(((i + 0.5) / files.length) * 100), `Merging ${files[i].name}...`);
    const src = await PDFDocument.load(files[i].bytes, { ignoreEncryption: true });
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    copied.forEach((p) => merged.addPage(p));
  }
  onProgress?.(100, 'Finalizing merged PDF...');
  return merged.save();
}

/* ==================== 2 & 3. EXTRACT / DELETE PAGES ==================== */
export async function extractPdfPages(
  bytes: Uint8Array,
  keepIndicesZeroBased: number[]
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const valid = keepIndicesZeroBased.filter((i) => i >= 0 && i < src.getPageCount());
  const copied = await out.copyPages(src, valid);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

/* ==================== 4. IMAGE TO PDF (JPG, PNG, WEBP) ==================== */
async function convertDataUrlToJpegOrPng(dataUrl: string): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      const isPng = dataUrl.startsWith('data:image/png');
      const outUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);
      const b64 = outUrl.split(',')[1];
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      resolve({ bytes, isPng });
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

export async function imagesToPdf(
  images: Array<{ dataUrl: string; name: string }>,
  options: {
    pageSize: 'fit' | 'a4' | 'letter';
    orientation: 'portrait' | 'landscape';
    marginPt: number;
  },
  onProgress?: (pct: number, status: string) => void
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  for (let i = 0; i < images.length; i++) {
    onProgress?.(Math.round(((i + 0.5) / images.length) * 100), `Adding ${images[i].name}...`);
    const { bytes, isPng } = await convertDataUrlToJpegOrPng(images[i].dataUrl);
    const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
    const imgW = embedded.width;
    const imgH = embedded.height;

    let pageW = imgW;
    let pageH = imgH;
    if (options.pageSize === 'a4') {
      pageW = options.orientation === 'portrait' ? 595.28 : 841.89;
      pageH = options.orientation === 'portrait' ? 841.89 : 595.28;
    } else if (options.pageSize === 'letter') {
      pageW = options.orientation === 'portrait' ? 612 : 792;
      pageH = options.orientation === 'portrait' ? 792 : 612;
    } else {
      pageW = imgW + options.marginPt * 2;
      pageH = imgH + options.marginPt * 2;
    }

    const page = pdfDoc.addPage([pageW, pageH]);
    const availW = Math.max(20, pageW - options.marginPt * 2);
    const availH = Math.max(20, pageH - options.marginPt * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;
    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
  }

  onProgress?.(100, 'Saving PDF...');
  return pdfDoc.save();
}

/* ==================== 5. COMPRESS PDF WITH OCR ==================== */
function sanitizeWinAnsi(str: string): string {
  return str.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function compressPdfWithOcr(
  bytes: Uint8Array,
  options: {
    jpegQuality: number;
    renderScale: number;
    enableOcr: boolean;
    ocrLang: string;
    onProgress?: (pct: number, status: string) => void;
  }
): Promise<{ pdfBytes: Uint8Array; ocrText: string; pageCount: number }> {
  const copy = bytes.slice();
  const pdf = await pdfjsLib.getDocument({ data: copy }).promise;
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  if (options.enableOcr) {
    options.onProgress?.(5, 'Initializing OCR engine...');
    worker = await createWorker(options.ocrLang || 'eng');
  }

  const allOcrText: string[] = [];

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const pctBase = Math.round(((i - 1) / pdf.numPages) * 90) + 5;
      options.onProgress?.(pctBase, `Compressing page ${i} of ${pdf.numPages}${options.enableOcr ? ' & running OCR' : ''}...`);

      const page = await pdf.getPage(i);
      const vp1 = page.getViewport({ scale: 1 });
      const vpRender = page.getViewport({ scale: options.renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vpRender.width));
      canvas.height = Math.max(1, Math.floor(vpRender.height));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: vpRender, canvas }).promise;

      const jpgDataUrl = canvas.toDataURL('image/jpeg', options.jpegQuality);
      const b64 = jpgDataUrl.split(',')[1];
      const bin = atob(b64);
      const jpgBytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) jpgBytes[k] = bin.charCodeAt(k);

      const embeddedJpg = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([vp1.width, vp1.height]);
      outPage.drawImage(embeddedJpg, {
        x: 0,
        y: 0,
        width: vp1.width,
        height: vp1.height,
      });

      if (worker) {
        const res = await worker.recognize(canvas);
        const pageText = (res.data.text || '').trim();
        if (pageText) allOcrText.push(`--- Page ${i} ---\n${pageText}`);

        const blocks = (res.data as unknown as {
          blocks?: Array<{
            paragraphs?: Array<{
              lines?: Array<{
                text?: string;
                bbox?: { x0: number; y0: number; x1: number; y1: number };
              }>;
            }>;
          }>;
        }).blocks;

        if (blocks && blocks.length > 0) {
          for (const blk of blocks) {
            for (const para of blk.paragraphs || []) {
              for (const ln of para.lines || []) {
                const clean = sanitizeWinAnsi(ln.text || '');
                if (!clean || !ln.bbox) continue;
                const xPt = (ln.bbox.x0 / canvas.width) * vp1.width;
                const boxH = ((ln.bbox.y1 - ln.bbox.y0) / canvas.height) * vp1.height;
                const yPt = vp1.height - (ln.bbox.y1 / canvas.height) * vp1.height;
                const fontSize = Math.max(5, Math.min(36, boxH * 0.82));
                outPage.drawText(clean, {
                  x: xPt,
                  y: Math.max(2, yPt),
                  size: fontSize,
                  font,
                  color: rgb(0, 0, 0),
                  opacity: 0,
                });
              }
            }
          }
        } else if (pageText) {
          const lines = pageText.split('\n').map(sanitizeWinAnsi).filter(Boolean);
          lines.forEach((ln, idx) => {
            outPage.drawText(ln, {
              x: 36,
              y: Math.max(12, vp1.height - 36 - idx * 14),
              size: 10,
              font,
              color: rgb(0, 0, 0),
              opacity: 0,
            });
          });
        }
      }
    }
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }

  options.onProgress?.(98, 'Saving compressed PDF...');
  const pdfBytes = await outDoc.save({ useObjectStreams: true });
  options.onProgress?.(100, 'Done!');
  return {
    pdfBytes,
    ocrText: allOcrText.join('\n\n'),
    pageCount: pdf.numPages,
  };
}

/* ==================== 6. PDF TO WORD (.DOCX) WITH LINKS, IMAGES, BULLETS & FORMAT ==================== */
function dataUrlToUint8(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function extractPdfPageEmbeddedImages(
  pdfPage: pdfjsLib.PDFPageProxy,
  vp1: pdfjsLib.PageViewport
): Promise<Array<{ yPt: number; widthPt: number; heightPt: number; pngBytes: Uint8Array }>> {
  const results: Array<{ yPt: number; widthPt: number; heightPt: number; pngBytes: Uint8Array }> = [];
  try {
    const opList = await pdfPage.getOperatorList();
    const OPS = pdfjsLib.OPS;
    const ctmStack: number[][] = [];
    let ctm = [1, 0, 0, 1, 0, 0];

    const multiply = (m1: number[], m2: number[]) => [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
    ];

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];
      if (fn === OPS.save) {
        ctmStack.push([...ctm]);
      } else if (fn === OPS.restore) {
        ctm = ctmStack.pop() || [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.transform && Array.isArray(args)) {
        ctm = multiply(ctm, args as number[]);
      } else if (fn === OPS.paintImageXObject && args?.[0]) {
        const objId = args[0] as string;
        if (!pdfPage.objs.has(objId)) continue;
        const imgObj = pdfPage.objs.get(objId) as {
          width?: number;
          height?: number;
          data?: Uint8ClampedArray;
          bitmap?: ImageBitmap;
          kind?: number;
        };
        if (!imgObj || (!imgObj.bitmap && !imgObj.data) || !imgObj.width || !imgObj.height) continue;

        const canvas = document.createElement('canvas');
        canvas.width = imgObj.width;
        canvas.height = imgObj.height;
        const ctx = canvas.getContext('2d')!;
        if (imgObj.bitmap) {
          ctx.drawImage(imgObj.bitmap, 0, 0);
        } else if (imgObj.data) {
          const rgba = new Uint8ClampedArray(imgObj.width * imgObj.height * 4);
          if (imgObj.data.length === imgObj.width * imgObj.height * 4) {
            rgba.set(imgObj.data);
          } else if (imgObj.data.length === imgObj.width * imgObj.height * 3) {
            for (let p = 0, q = 0; p < imgObj.data.length; p += 3, q += 4) {
              rgba[q] = imgObj.data[p];
              rgba[q + 1] = imgObj.data[p + 1];
              rgba[q + 2] = imgObj.data[p + 2];
              rgba[q + 3] = 255;
            }
          }
          ctx.putImageData(new ImageData(rgba, imgObj.width, imgObj.height), 0, 0);
        }

        const tx = pdfjsLib.Util.transform(vp1.transform, ctm);
        const wPt = Math.max(24, Math.min(460, Math.abs(tx[0]) || imgObj.width));
        const hPt = Math.max(24, Math.min(460, Math.abs(tx[3]) || imgObj.height));
        const yPt = tx[5] - hPt;
        const pngBytes = dataUrlToUint8(canvas.toDataURL('image/png'));
        results.push({ yPt, widthPt: wPt, heightPt: hPt, pngBytes });
      }
    }
  } catch {
    // ignore image extraction errors on exotic streams
  }
  return results;
}

export async function pdfToWordDocx(
  bytes: Uint8Array,
  options: {
    useOcrFallback: boolean;
    onProgress?: (pct: number, status: string) => void;
  }
): Promise<{ docxBlob: Blob; previewLines: string[]; pageCount: number }> {
  options.onProgress?.(10, 'Reading PDF text, links, images & formatting...');
  const loaded = await loadPdfDocument(bytes);
  const rawPdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const children: Paragraph[] = [];
  const previewLines: string[] = [];

  let ocrWorker: Awaited<ReturnType<typeof createWorker>> | null = null;

  try {
    for (let pIdx = 0; pIdx < loaded.pages.length; pIdx++) {
      const page = loaded.pages[pIdx];
      const pdfJsPage = await rawPdf.getPage(pIdx + 1);
      const vp1 = pdfJsPage.getViewport({ scale: 1 });

      options.onProgress?.(
        Math.round(15 + (pIdx / loaded.pages.length) * 75),
        `Converting page ${pIdx + 1} of ${loaded.pages.length} to Word...`
      );

      if (pIdx > 0) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }

      // Extract link annotations (URLs) on this page
      const annots = await pdfJsPage.getAnnotations();
      const linkAnnots: Array<{ x1: number; y1: number; x2: number; y2: number; url: string }> = [];
      for (const a of annots as Array<{ subtype?: string; url?: string; rect?: number[] }>) {
        if (a.subtype === 'Link' && a.url && a.rect && a.rect.length === 4) {
          const [rx1, ry1] = vp1.convertToViewportPoint(a.rect[0], a.rect[1]);
          const [rx2, ry2] = vp1.convertToViewportPoint(a.rect[2], a.rect[3]);
          linkAnnots.push({
            x1: Math.min(rx1, rx2),
            y1: Math.min(ry1, ry2),
            x2: Math.max(rx1, rx2),
            y2: Math.max(ry1, ry2),
            url: a.url,
          });
        }
      }

      // Extract embedded pictures/diagrams from PDF page
      const embeddedImgs = await extractPdfPageEmbeddedImages(pdfJsPage, vp1);
      let nextImgIdx = 0;
      embeddedImgs.sort((a, b) => a.yPt - b.yPt);

      if (page.extractedSpans.length > 0) {
        const sorted = [...page.extractedSpans].sort((a, b) =>
          Math.abs(a.yPt - b.yPt) < 4 ? a.xPt - b.xPt : a.yPt - b.yPt
        );
        const lines: Array<typeof sorted> = [];
        for (const sp of sorted) {
          const lastLine = lines[lines.length - 1];
          if (lastLine && Math.abs(lastLine[0].yPt - sp.yPt) <= Math.max(4, sp.fontSizePt * 0.45)) {
            lastLine.push(sp);
          } else {
            lines.push([sp]);
          }
        }

        for (const ln of lines) {
          ln.sort((a, b) => a.xPt - b.xPt);
          const lineY = ln[0].yPt;

          // Insert any embedded images sitting above this text line
          while (nextImgIdx < embeddedImgs.length && embeddedImgs[nextImgIdx].yPt <= lineY) {
            const img = embeddedImgs[nextImgIdx++];
            children.push(
              new Paragraph({
                children: [
                  new ImageRun({
                    data: img.pngBytes,
                    type: 'png',
                    transformation: {
                      width: Math.round(img.widthPt * 1.33),
                      height: Math.round(img.heightPt * 1.33),
                    },
                  }),
                ],
                spacing: { after: 120 },
              })
            );
          }

          const lineText = ln.map((s) => s.text).join(' ').trim();
          const bulletMatch = lineText.match(/^([•▪○●‣◦\-*])\s+(.*)$/);
          const leftX = ln[0].xPt;
          const rightEdge = ln[ln.length - 1].xPt + ln[ln.length - 1].widthPt;
          const centerOffset = Math.abs((leftX + rightEdge) / 2 - page.widthPt / 2);
          const alignment =
            centerOffset < 28 && rightEdge - leftX < page.widthPt * 0.65
              ? AlignmentType.CENTER
              : leftX > page.widthPt * 0.62
              ? AlignmentType.RIGHT
              : AlignmentType.LEFT;

          const paragraphRuns: Array<TextRun | ExternalHyperlink> = [];
          ln.forEach((sp, idx) => {
            let txt = sp.text;
            if (idx === 0 && bulletMatch) {
              txt = bulletMatch[2];
            }
            const prefix = idx > 0 ? '  ' : '';
            const matchingLink = linkAnnots.find(
              (la) =>
                sp.xPt + sp.widthPt >= la.x1 - 4 &&
                sp.xPt <= la.x2 + 4 &&
                sp.yPt + sp.heightPt >= la.y1 - 4 &&
                sp.yPt <= la.y2 + 4
            );
            const urlMatch = txt.match(/(https?:\/\/[^\s]+|www\.[^\s]+)/i);
            const linkHref = matchingLink?.url || (urlMatch ? (urlMatch[1].startsWith('http') ? urlMatch[1] : `https://${urlMatch[1]}`) : undefined);

            const run = new TextRun({
              text: prefix + txt,
              bold: sp.bold,
              italics: sp.italic,
              size: Math.max(12, Math.min(96, Math.round(sp.fontSizePt * 2))),
              font: mapPdfFontToWordFont(sp.fontFamilyLabel, sp.fontName),
              color: linkHref ? '0563C1' : sp.color && sp.color !== '#000000' ? sp.color.replace('#', '') : undefined,
              underline: linkHref ? {} : undefined,
            });

            if (linkHref) {
              paragraphRuns.push(new ExternalHyperlink({ link: linkHref, children: [run] }));
            } else {
              paragraphRuns.push(run);
            }
          });

          previewLines.push(lineText);
          children.push(
            new Paragraph({
              children: paragraphRuns,
              alignment,
              bullet: bulletMatch ? { level: 0 } : undefined,
              indent: !bulletMatch && alignment === AlignmentType.LEFT && leftX > 82 ? { left: Math.round((leftX - 72) * 15) } : undefined,
              spacing: { after: 90 },
            })
          );
        }

        // Remaining images below last text line
        while (nextImgIdx < embeddedImgs.length) {
          const img = embeddedImgs[nextImgIdx++];
          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: img.pngBytes,
                  type: 'png',
                  transformation: {
                    width: Math.round(img.widthPt * 1.33),
                    height: Math.round(img.heightPt * 1.33),
                  },
                }),
              ],
              spacing: { after: 120 },
            })
          );
        }
      } else if (options.useOcrFallback && page.renderDataUrl) {
        if (!ocrWorker) {
          options.onProgress?.(40, 'Scanned page detected — running OCR...');
          ocrWorker = await createWorker('eng');
        }
        const res = await ocrWorker.recognize(page.renderDataUrl);
        const txtLines = (res.data.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
        for (const tl of txtLines) {
          previewLines.push(tl);
          children.push(
            new Paragraph({
              children: [new TextRun({ text: tl, size: 22 })],
              spacing: { after: 90 },
            })
          );
        }
      }
    }
  } finally {
    if (ocrWorker) await ocrWorker.terminate();
  }

  if (children.length === 0) {
    children.push(new Paragraph({ children: [new TextRun('(Empty document)')] }));
  }

  options.onProgress?.(95, 'Packaging .docx file...');
  const doc = new Document({
    sections: [{ children }],
  });
  const docxBlob = await Packer.toBlob(doc);
  options.onProgress?.(100, 'Done!');
  return { docxBlob, previewLines, pageCount: loaded.pages.length };
}

/* ==================== 7. WORD (.DOCX) TO PDF WITH FORMAT, EMOJIS, BULLETS, LINKS, TABLES & IMAGES ==================== */
interface WordRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: string;
  fontFamily?: string;
  fontSizePt?: number;
  highlight?: string;
  hasExplicitSize?: boolean;
  href?: string;
}

interface WordBlock {
  kind: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'img' | 'tr';
  runs: WordRun[];
  cells?: WordRun[][];
  imgSrc?: string;
  listPrefix?: string;
  align?: 'left' | 'center' | 'right';
}

const WORD_HIGHLIGHT_MAP: Record<string, string> = {
  yellow: '#FFF59D',
  green: '#A5D6A7',
  cyan: '#80DEEA',
  magenta: '#F48FB1',
  blue: '#90CAF9',
  red: '#EF9A9A',
  darkblue: '#5C6BC0',
  darkcyan: '#4DB6AC',
  darkgreen: '#66BB6A',
  darkmagenta: '#BA68C8',
  darkred: '#E57373',
  darkyellow: '#FFD54F',
  darkgray: '#B0BEC5',
  lightgray: '#E0E0E0',
};

function mapWordFontToCss(fontFamily?: string): string {
  const emoji = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji"';
  const raw = (fontFamily || '').trim();
  if (!raw) return `Calibri, "Carlito", "Segoe UI", Arial, ${emoji}, sans-serif`;
  const low = raw.toLowerCase();
  if (low.includes('times')) return `'Times New Roman', 'Liberation Serif', Times, Georgia, ${emoji}, serif`;
  if (low.includes('georgia')) return `Georgia, 'Times New Roman', ${emoji}, serif`;
  if (low.includes('cambria')) return `Cambria, Georgia, 'Times New Roman', ${emoji}, serif`;
  if (low.includes('garamond')) return `Garamond, 'Times New Roman', Georgia, ${emoji}, serif`;
  if (low.includes('palatino')) return `'Palatino Linotype', Palatino, Georgia, ${emoji}, serif`;
  if (low.includes('consolas')) return `Consolas, 'Courier New', monospace, ${emoji}`;
  if (low.includes('courier') || low.includes('mono')) return `'Courier New', 'Liberation Mono', Courier, ${emoji}, monospace`;
  if (low.includes('verdana')) return `Verdana, Geneva, ${emoji}, sans-serif`;
  if (low.includes('tahoma')) return `Tahoma, Geneva, ${emoji}, sans-serif`;
  if (low.includes('trebuchet')) return `'Trebuchet MS', Arial, ${emoji}, sans-serif`;
  if (low.includes('segoe ui')) return `'Segoe UI', Tahoma, Arial, ${emoji}, sans-serif`;
  if (low.includes('arial')) return `Arial, 'Arimo', 'Liberation Sans', Helvetica, ${emoji}, sans-serif`;
  if (low.includes('helvetica')) return `'Helvetica Neue', Helvetica, Arial, ${emoji}, sans-serif`;
  if (low.includes('calibri')) return `Calibri, 'Carlito', 'Segoe UI', Arial, ${emoji}, sans-serif`;
  if (low.includes('comic')) return `'Comic Sans MS', cursive, ${emoji}, sans-serif`;
  if (low.includes('impact')) return `Impact, Charcoal, ${emoji}, sans-serif`;
  return `'${raw.replace(/'/g, '')}', Calibri, Arial, ${emoji}, sans-serif`;
}

function classifyPdfFallbackFont(fontFamily?: string): 'times' | 'courier' | 'helvetica' {
  const low = (fontFamily || '').toLowerCase();
  if (low.includes('courier') || low.includes('consolas') || low.includes('mono')) return 'courier';
  if (low.includes('times') || low.includes('georgia') || low.includes('cambria') || low.includes('garamond') || low.includes('palatino') || low.includes('serif')) {
    return 'times';
  }
  return 'helvetica';
}

function xmlDirectChildren(el: Element | null | undefined, localName: string): Element[] {
  if (!el) return [];
  const res: Element[] = [];
  for (let i = 0; i < el.children.length; i++) {
    const ch = el.children[i];
    if (ch.localName === localName) res.push(ch);
  }
  return res;
}

function xmlFirstChild(el: Element | null | undefined, localName: string): Element | null {
  if (!el) return null;
  for (let i = 0; i < el.children.length; i++) {
    const ch = el.children[i];
    if (ch.localName === localName) return ch;
  }
  return null;
}

function xmlAttr(el: Element | null | undefined, localName: string): string | null {
  if (!el) return null;
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    if (a.localName === localName) return a.value;
  }
  return null;
}

function xmlBoolProp(rPr: Element | null, tagName: string): boolean | undefined {
  const el = xmlFirstChild(rPr, tagName);
  if (!el) return undefined;
  const val = (xmlAttr(el, 'val') || '').toLowerCase();
  if (val === '0' || val === 'false' || val === 'off' || val === 'none') return false;
  return true;
}

interface OoxmlStylePartial {
  fontFamily?: string;
  fontSizePt?: number;
  color?: string;
  highlight?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  align?: 'left' | 'center' | 'right';
}

function parseOoxmlRPr(
  rPr: Element | null,
  themeFonts: { major?: string; minor?: string }
): OoxmlStylePartial {
  if (!rPr) return {};
  const out: OoxmlStylePartial = {};

  const rFonts = xmlFirstChild(rPr, 'rFonts');
  if (rFonts) {
    const explicit =
      xmlAttr(rFonts, 'ascii') ||
      xmlAttr(rFonts, 'hAnsi') ||
      xmlAttr(rFonts, 'cs') ||
      xmlAttr(rFonts, 'eastAsia');
    if (explicit) {
      out.fontFamily = explicit;
    } else {
      const theme = xmlAttr(rFonts, 'asciiTheme') || xmlAttr(rFonts, 'hAnsiTheme') || '';
      if (theme.startsWith('major') && themeFonts.major) out.fontFamily = themeFonts.major;
      else if (theme.startsWith('minor') && themeFonts.minor) out.fontFamily = themeFonts.minor;
    }
  }

  const sz = xmlFirstChild(rPr, 'sz');
  const szVal = xmlAttr(sz, 'val');
  if (szVal) {
    const halfPts = parseFloat(szVal);
    if (!Number.isNaN(halfPts) && halfPts > 0) {
      out.fontSizePt = halfPts / 2;
    }
  }

  const colorEl = xmlFirstChild(rPr, 'color');
  const colorVal = xmlAttr(colorEl, 'val');
  if (colorVal && /^[0-9a-fA-F]{6}$/.test(colorVal)) {
    out.color = `#${colorVal.toUpperCase()}`;
  }

  const hlEl = xmlFirstChild(rPr, 'highlight');
  const hlVal = (xmlAttr(hlEl, 'val') || '').toLowerCase();
  if (hlVal && WORD_HIGHLIGHT_MAP[hlVal]) {
    out.highlight = WORD_HIGHLIGHT_MAP[hlVal];
  } else {
    const shdEl = xmlFirstChild(rPr, 'shd');
    const fill = xmlAttr(shdEl, 'fill');
    if (fill && /^[0-9a-fA-F]{6}$/.test(fill) && fill.toUpperCase() !== 'FFFFFF') {
      out.highlight = `#${fill.toUpperCase()}`;
    }
  }

  const b = xmlBoolProp(rPr, 'b');
  if (b !== undefined) out.bold = b;
  const i = xmlBoolProp(rPr, 'i');
  if (i !== undefined) out.italic = i;
  const u = xmlBoolProp(rPr, 'u');
  if (u !== undefined) out.underline = u;
  const strike = xmlBoolProp(rPr, 'strike') ?? xmlBoolProp(rPr, 'dstrike');
  if (strike !== undefined) out.strike = strike;

  return out;
}

function parseOoxmlAlign(pPr: Element | null): 'left' | 'center' | 'right' | undefined {
  const jc = xmlFirstChild(pPr, 'jc');
  const val = (xmlAttr(jc, 'val') || '').toLowerCase();
  if (val === 'center') return 'center';
  if (val === 'right' || val === 'end') return 'right';
  if (val === 'left' || val === 'start' || val === 'both') return 'left';
  return undefined;
}

interface OoxmlParagraph {
  normText: string;
  align?: 'left' | 'center' | 'right';
  runs: WordRun[];
}

function mergeDefined(base: OoxmlStylePartial, over: OoxmlStylePartial): OoxmlStylePartial {
  return {
    fontFamily: over.fontFamily !== undefined ? over.fontFamily : base.fontFamily,
    fontSizePt: over.fontSizePt !== undefined ? over.fontSizePt : base.fontSizePt,
    color: over.color !== undefined ? over.color : base.color,
    highlight: over.highlight !== undefined ? over.highlight : base.highlight,
    bold: over.bold !== undefined ? over.bold : base.bold,
    italic: over.italic !== undefined ? over.italic : base.italic,
    underline: over.underline !== undefined ? over.underline : base.underline,
    strike: over.strike !== undefined ? over.strike : base.strike,
    align: over.align !== undefined ? over.align : base.align,
  };
}

async function extractOoxmlParagraphStyles(arrayBuffer: ArrayBuffer): Promise<OoxmlParagraph[]> {
  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    const parser = new DOMParser();

    // 1. Theme fonts (minor/major Latin)
    const themeFonts: { major?: string; minor?: string } = {};
    const themeFile = zip.file('word/theme/theme1.xml');
    if (themeFile) {
      const themeXml = await themeFile.async('string');
      const themeDoc = parser.parseFromString(themeXml, 'application/xml');
      const majorEl = themeDoc.getElementsByTagNameNS('*', 'majorFont')[0];
      const minorEl = themeDoc.getElementsByTagNameNS('*', 'minorFont')[0];
      const majorLatin = xmlFirstChild(majorEl, 'latin');
      const minorLatin = xmlFirstChild(minorEl, 'latin');
      const maj = xmlAttr(majorLatin, 'typeface');
      const min = xmlAttr(minorLatin, 'typeface');
      if (maj) themeFonts.major = maj;
      if (min) themeFonts.minor = min;
    }

    // 2. Styles & docDefaults
    let docDefaults: OoxmlStylePartial = {
      fontFamily: themeFonts.minor || 'Calibri',
      color: '#1a1a1a',
    };
    const rawStyles = new Map<string, { basedOn?: string; props: OoxmlStylePartial }>();
    let defaultParagraphStyleId = 'Normal';

    const stylesFile = zip.file('word/styles.xml');
    if (stylesFile) {
      const stylesXml = await stylesFile.async('string');
      const stylesDoc = parser.parseFromString(stylesXml, 'application/xml');
      const docDefEl = stylesDoc.getElementsByTagNameNS('*', 'docDefaults')[0];
      if (docDefEl) {
        const rPrDef = xmlFirstChild(xmlFirstChild(docDefEl, 'rPrDefault'), 'rPr');
        const pPrDef = xmlFirstChild(xmlFirstChild(docDefEl, 'pPrDefault'), 'pPr');
        docDefaults = mergeDefined(docDefaults, {
          ...parseOoxmlRPr(rPrDef, themeFonts),
          align: parseOoxmlAlign(pPrDef),
        });
      }

      const styleEls = Array.from(stylesDoc.getElementsByTagNameNS('*', 'style'));
      for (const st of styleEls) {
        const styleId = xmlAttr(st, 'styleId');
        if (!styleId) continue;
        if (xmlAttr(st, 'default') === '1' && xmlAttr(st, 'type') === 'paragraph') {
          defaultParagraphStyleId = styleId;
        }
        const basedOn = xmlAttr(xmlFirstChild(st, 'basedOn'), 'val') || undefined;
        const pPr = xmlFirstChild(st, 'pPr');
        const rPr = xmlFirstChild(st, 'rPr');
        rawStyles.set(styleId, {
          basedOn,
          props: {
            ...parseOoxmlRPr(rPr, themeFonts),
            align: parseOoxmlAlign(pPr),
          },
        });
      }
    }

    const resolveStyle = (styleId?: string, visited = new Set<string>()): OoxmlStylePartial => {
      if (!styleId || visited.has(styleId)) return {};
      visited.add(styleId);
      const entry = rawStyles.get(styleId);
      if (!entry) return {};
      const parentProps = entry.basedOn ? resolveStyle(entry.basedOn, visited) : {};
      return mergeDefined(parentProps, entry.props);
    };

    // 3. Relationships for hyperlinks
    const relsMap = new Map<string, string>();
    const relsFile = zip.file('word/_rels/document.xml.rels');
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const relEls = Array.from(relsDoc.getElementsByTagNameNS('*', 'Relationship'));
      for (const rel of relEls) {
        const id = xmlAttr(rel, 'Id');
        const target = xmlAttr(rel, 'Target');
        const type = xmlAttr(rel, 'Type') || '';
        if (id && target && type.endsWith('/hyperlink')) {
          relsMap.set(id, target);
        }
      }
    }

    // 4. Document paragraphs in document order
    const docFile = zip.file('word/document.xml');
    if (!docFile) return [];
    const docXml = await docFile.async('string');
    const doc = parser.parseFromString(docXml, 'application/xml');
    const pEls = Array.from(doc.getElementsByTagNameNS('*', 'p'));

    const paragraphs: OoxmlParagraph[] = [];
    for (const pEl of pEls) {
      const pPr = xmlFirstChild(pEl, 'pPr');
      const pStyleId = xmlAttr(xmlFirstChild(pPr, 'pStyle'), 'val') || defaultParagraphStyleId;
      const inheritedPStyle = mergeDefined(docDefaults, resolveStyle(pStyleId));
      const pRPr = parseOoxmlRPr(xmlFirstChild(pPr, 'rPr'), themeFonts);
      const pBase = mergeDefined(inheritedPStyle, pRPr);
      const align = parseOoxmlAlign(pPr) || pBase.align;

      const runs: WordRun[] = [];
      const pushRunElement = (rEl: Element, href?: string) => {
        const rPr = xmlFirstChild(rEl, 'rPr');
        const cStyleId = xmlAttr(xmlFirstChild(rPr, 'rStyle'), 'val') || undefined;
        const cStyle = resolveStyle(cStyleId);
        const rProps = parseOoxmlRPr(rPr, themeFonts);
        const finalProps = mergeDefined(mergeDefined(pBase, cStyle), rProps);

        let text = '';
        for (let ci = 0; ci < rEl.children.length; ci++) {
          const ch = rEl.children[ci];
          if (ch.localName === 't') text += ch.textContent || '';
          else if (ch.localName === 'tab') text += '    ';
          else if (ch.localName === 'br' || ch.localName === 'cr') text += '\n';
        }
        if (!text) return;

        const isLink = Boolean(href);
        runs.push({
          text,
          bold: Boolean(finalProps.bold),
          italic: Boolean(finalProps.italic),
          underline: Boolean(finalProps.underline || isLink),
          strike: Boolean(finalProps.strike),
          color: isLink && !rProps.color ? '#0563C1' : finalProps.color || '#1a1a1a',
          fontFamily: finalProps.fontFamily || docDefaults.fontFamily,
          fontSizePt: finalProps.fontSizePt,
          hasExplicitSize: Boolean(rProps.fontSizePt || cStyle.fontSizePt || pRPr.fontSizePt || inheritedPStyle.fontSizePt),
          highlight: finalProps.highlight,
          href,
        });
      };

      for (let i = 0; i < pEl.children.length; i++) {
        const child = pEl.children[i];
        if (child.localName === 'r') {
          pushRunElement(child);
        } else if (child.localName === 'hyperlink') {
          const rId = xmlAttr(child, 'id');
          const href = (rId && relsMap.get(rId)) || undefined;
          for (const subR of xmlDirectChildren(child, 'r')) {
            pushRunElement(subR, href);
          }
        }
      }

      const normText = runs
        .map((r) => r.text)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (normText) {
        paragraphs.push({ normText, align, runs });
      }
    }

    return paragraphs;
  } catch {
    return [];
  }
}

function normMatchText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function enrichBlocksWithOoxml(blocks: WordBlock[], xmlParagraphs: OoxmlParagraph[]): void {
  if (xmlParagraphs.length === 0) return;
  let cursor = 0;

  const mergeHrefs = (xmlRuns: WordRun[], htmlRuns: WordRun[], forceBold?: boolean): WordRun[] => {
    const htmlHref = htmlRuns.find((r) => r.href)?.href;
    return xmlRuns.map((xr) => {
      let href = xr.href;
      if (!href && htmlHref && xr.text.trim()) {
        const matched = htmlRuns.find((hr) => hr.href && (hr.text.includes(xr.text) || xr.text.includes(hr.text)));
        if (matched) href = matched.href;
      }
      return {
        ...xr,
        bold: xr.bold || Boolean(forceBold),
        underline: xr.underline || Boolean(href),
        color: href && xr.color === '#1a1a1a' ? '#0563C1' : xr.color,
        href,
      };
    });
  };

  const findMatch = (target: string): number => {
    if (!target) return -1;
    const limit = Math.min(xmlParagraphs.length, cursor + 20);
    for (let j = cursor; j < limit; j++) {
      const candidate = xmlParagraphs[j].normText;
      if (candidate === target) return j;
    }
    for (let j = cursor; j < limit; j++) {
      const candidate = xmlParagraphs[j].normText;
      if (candidate && (candidate.includes(target) || target.includes(candidate))) return j;
    }
    return -1;
  };

  for (const blk of blocks) {
    if (blk.kind === 'img') continue;

    if (blk.kind === 'tr' && blk.cells) {
      for (let c = 0; c < blk.cells.length; c++) {
        const cellRuns = blk.cells[c];
        const target = normMatchText(cellRuns.map((r) => r.text).join(''));
        if (!target) continue;
        const idx = findMatch(target);
        if (idx !== -1) {
          const isTh = cellRuns.some((r) => r.bold);
          blk.cells[c] = mergeHrefs(xmlParagraphs[idx].runs, cellRuns, isTh);
          cursor = idx + 1;
        }
      }
      continue;
    }

    const target = normMatchText(blk.runs.map((r) => r.text).join(''));
    const idx = findMatch(target);
    if (idx !== -1) {
      const xp = xmlParagraphs[idx];
      blk.align = xp.align || blk.align;
      blk.runs = mergeHrefs(xp.runs, blk.runs, blk.kind.startsWith('h'));
      cursor = idx + 1;
    }
  }
}

function collectWordRuns(
  node: Node,
  state: { bold: boolean; italic: boolean; underline: boolean; strike: boolean; color: string; href?: string },
  out: WordRun[]
): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const txt = node.textContent || '';
    if (txt) out.push({ text: txt, ...state });
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    out.push({ text: '\n', ...state });
    return;
  }
  const href = tag === 'a' ? el.getAttribute('href') || state.href : state.href;
  const nextState = {
    bold: state.bold || tag === 'strong' || tag === 'b' || tag === 'th',
    italic: state.italic || tag === 'em' || tag === 'i',
    underline: state.underline || tag === 'u' || tag === 'a',
    strike: state.strike || tag === 's' || tag === 'del' || tag === 'strike',
    color: tag === 'a' ? '#0563C1' : el.style.color || state.color,
    href,
  };
  for (const child of Array.from(el.childNodes)) {
    collectWordRuns(child, nextState, out);
  }
}

function parseMammothHtmlRich(html: string): WordBlock[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const blocks: WordBlock[] = [];

  const walk = (el: Element, orderedIndex?: number) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'img') {
      const src = el.getAttribute('src');
      if (src) blocks.push({ kind: 'img', runs: [], imgSrc: src });
      return;
    }
    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const runs: WordRun[] = [];
      collectWordRuns(el, { bold: true, italic: false, underline: false, strike: false, color: '#111111' }, runs);
      if (runs.length > 0) blocks.push({ kind: tag === 'h1' ? 'h1' : tag === 'h2' ? 'h2' : 'h3', runs });
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      let idx = 1;
      Array.from(el.children).forEach((child) => {
        if (child.tagName.toLowerCase() === 'li') {
          walk(child, tag === 'ol' ? idx++ : undefined);
        }
      });
      return;
    }
    if (tag === 'li') {
      const runs: WordRun[] = [];
      collectWordRuns(el, { bold: false, italic: false, underline: false, strike: false, color: '#1a1a1a' }, runs);
      blocks.push({ kind: 'li', runs, listPrefix: orderedIndex ? `${orderedIndex}. ` : '• ' });
      return;
    }
    if (tag === 'p') {
      el.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src');
        if (src) blocks.push({ kind: 'img', runs: [], imgSrc: src });
      });
      const runs: WordRun[] = [];
      collectWordRuns(el, { bold: false, italic: false, underline: false, strike: false, color: '#1a1a1a' }, runs);
      if (runs.some((r) => r.text.trim())) {
        blocks.push({ kind: 'p', runs });
      }
      return;
    }
    if (tag === 'tr') {
      const cells = Array.from(el.querySelectorAll('td, th')).map((cell) => {
        const runs: WordRun[] = [];
        collectWordRuns(
          cell,
          { bold: cell.tagName.toLowerCase() === 'th', italic: false, underline: false, strike: false, color: '#1a1a1a' },
          runs
        );
        return runs;
      });
      if (cells.length > 0) blocks.push({ kind: 'tr', runs: [], cells });
      return;
    }
    for (const child of Array.from(el.children)) {
      walk(child);
    }
  };

  for (const child of Array.from(doc.body.children)) {
    walk(child);
  }
  return blocks;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function wordToPdfBytes(
  arrayBuffer: ArrayBuffer,
  options?: {
    pageSize?: 'a4' | 'letter';
    onProgress?: (pct: number, status: string) => void;
  }
): Promise<{ pdfBytes: Uint8Array; htmlPreview: string }> {
  options?.onProgress?.(18, 'Parsing Word (.docx) fonts, colors, sizes, links, images & bullets...');
  const [{ value: htmlPreview }, xmlParagraphs] = await Promise.all([
    mammoth.convertToHtml({ arrayBuffer }),
    extractOoxmlParagraphStyles(arrayBuffer),
  ]);
  const blocks = parseMammothHtmlRich(htmlPreview);
  enrichBlocksWithOoxml(blocks, xmlParagraphs);

  const pageW = options?.pageSize === 'letter' ? 612 : 595.28;
  const pageH = options?.pageSize === 'letter' ? 792 : 841.89;
  const scale = 2.5;
  const margin = 52;
  const maxLineW = pageW - margin * 2;

  interface PageCanvasRecord {
    canvas: HTMLCanvasElement;
    links: Array<{ xPt: number; yPt: number; wPt: number; hPt: number; url: string }>;
    invisibleText: Array<{
      text: string;
      xPt: number;
      yPt: number;
      size: number;
      fontKind: 'times' | 'courier' | 'helvetica';
      bold: boolean;
      italic: boolean;
    }>;
  }

  const pageRecords: PageCanvasRecord[] = [];
  const createPageCanvas = (): PageCanvasRecord => {
    const c = document.createElement('canvas');
    c.width = Math.round(pageW * scale);
    c.height = Math.round(pageH * scale);
    const ctx = c.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);
    const rec: PageCanvasRecord = { canvas: c, links: [], invisibleText: [] };
    pageRecords.push(rec);
    return rec;
  };

  let curPage = createPageCanvas();
  let curCtx = curPage.canvas.getContext('2d')!;
  let cursorY = margin;

  const ensureSpace = (neededPt: number) => {
    if (cursorY + neededPt > pageH - margin) {
      curPage = createPageCanvas();
      curCtx = curPage.canvas.getContext('2d')!;
      cursorY = margin;
    }
  };

  options?.onProgress?.(55, 'Rendering pages with emojis, icons, bullets & images...');

  for (const blk of blocks) {
    if (blk.kind === 'img' && blk.imgSrc) {
      try {
        const img = await loadHtmlImage(blk.imgSrc);
        const s = Math.min(1, maxLineW / img.width, (pageH - margin * 2) / img.height);
        const dw = img.width * s;
        const dh = img.height * s;
        ensureSpace(dh + 10);
        curCtx.drawImage(img, margin, cursorY, dw, dh);
        cursorY += dh + 12;
      } catch {
        // ignore bad image
      }
      continue;
    }

    if (blk.kind === 'tr' && blk.cells) {
      const colCount = Math.max(1, blk.cells.length);
      const colW = maxLineW / colCount;
      const cellMaxSize = blk.cells.reduce((mx, cr) => {
        for (const r of cr) mx = Math.max(mx, r.fontSizePt || 10.5);
        return mx;
      }, 10.5);
      const rowH = Math.max(24, Math.ceil(cellMaxSize * 1.45 + 10));
      ensureSpace(rowH + 4);
      blk.cells.forEach((cellRuns, cIdx) => {
        const cx = margin + cIdx * colW;
        curCtx.strokeStyle = '#CCCCCC';
        curCtx.lineWidth = 0.8;
        curCtx.strokeRect(cx, cursorY, colW, rowH);
        let runX = cx + 6;
        const maxCellX = cx + colW - 6;
        for (const r of cellRuns) {
          if (runX >= maxCellX) break;
          const rSize = Math.min(18, r.fontSizePt || 10.5);
          const rFont = mapWordFontToCss(r.fontFamily);
          curCtx.font = `${r.italic ? 'italic ' : ''}${r.bold ? '700 ' : '400 '}${rSize}px ${rFont}`;
          curCtx.fillStyle = r.color || '#1a1a1a';
          curCtx.textBaseline = 'top';
          const availCellW = Math.max(8, maxCellX - runX);
          const measuredW = curCtx.measureText(r.text).width;
          const drawW = Math.min(measuredW, availCellW);
          const cellTop = cursorY + Math.max(4, (rowH - rSize * 1.2) / 2);
          if (r.highlight) {
            curCtx.fillStyle = r.highlight;
            curCtx.fillRect(runX, cellTop - 1, drawW, rSize * 1.2);
            curCtx.fillStyle = r.color || '#1a1a1a';
          }
          curCtx.fillText(r.text, runX, cellTop, availCellW);
          if (r.href) {
            curPage.links.push({ xPt: runX, yPt: cellTop, wPt: drawW, hPt: rSize * 1.3, url: r.href });
          }
          const safeAscii = sanitizeWinAnsi(r.text);
          if (safeAscii) {
            curPage.invisibleText.push({
              text: safeAscii,
              xPt: runX,
              yPt: cellTop + rSize,
              size: rSize,
              fontKind: classifyPdfFallbackFont(r.fontFamily),
              bold: r.bold,
              italic: r.italic,
            });
          }
          runX += drawW;
        }
      });
      cursorY += rowH;
      continue;
    }

    const blockDefaultSize = blk.kind === 'h1' ? 20 : blk.kind === 'h2' ? 16 : blk.kind === 'h3' ? 13.5 : 11;
    const getRunSize = (r: WordRun) => r.fontSizePt || blockDefaultSize;
    const getRunCss = (r: WordRun) => `${r.italic ? 'italic ' : ''}${r.bold ? '700 ' : '400 '}${getRunSize(r)}px ${mapWordFontToCss(r.fontFamily)}`;
    const spaceAfter = blk.kind.startsWith('h') ? 9 : 6;
    const startX = blk.kind === 'li' ? margin + 16 : margin;
    const availW = blk.kind === 'li' ? maxLineW - 16 : maxLineW;

    const firstRun = blk.runs[0];
    const runs: WordRun[] = blk.listPrefix
      ? [
          {
            text: blk.listPrefix,
            bold: true,
            italic: false,
            underline: false,
            strike: false,
            color: firstRun?.color || '#1a1a1a',
            fontFamily: firstRun?.fontFamily,
            fontSizePt: firstRun?.fontSizePt,
          },
          ...blk.runs,
        ]
      : blk.runs;

    const tokens: Array<{ word: string; run: WordRun; isNewline?: boolean }> = [];
    for (const r of runs) {
      const segs = r.text.split('\n');
      segs.forEach((seg, sIdx) => {
        if (sIdx > 0) tokens.push({ word: '', run: r, isNewline: true });
        for (const p of seg.split(/(\s+)/)) {
          if (p) tokens.push({ word: p, run: r });
        }
      });
    }

    let lineTokens: typeof tokens = [];
    let lineW = 0;

    const flushLine = () => {
      if (lineTokens.length === 0) return;
      while (lineTokens.length > 0 && !lineTokens[lineTokens.length - 1].word.trim()) {
        lineTokens.pop();
      }
      if (lineTokens.length === 0) {
        lineW = 0;
        return;
      }

      let maxLineFontSize = blockDefaultSize;
      let actualLineW = 0;
      const widths = lineTokens.map((tk) => {
        const sz = getRunSize(tk.run);
        if (sz > maxLineFontSize) maxLineFontSize = sz;
        curCtx.font = getRunCss(tk.run);
        const w = curCtx.measureText(tk.word).width;
        actualLineW += w;
        return w;
      });
      const lineH = maxLineFontSize * 1.44;
      ensureSpace(lineH);

      let x = startX;
      if (blk.align === 'center') {
        x = startX + Math.max(0, (availW - actualLineW) / 2);
      } else if (blk.align === 'right') {
        x = startX + Math.max(0, availW - actualLineW);
      }

      lineTokens.forEach((tk, tIdx) => {
        const r = tk.run;
        const rSize = getRunSize(r);
        const yPos = cursorY + (maxLineFontSize - rSize) * 0.85;
        const w = widths[tIdx];

        if (r.highlight && tk.word) {
          curCtx.fillStyle = r.highlight;
          curCtx.fillRect(x, yPos - 1, w, rSize * 1.2);
        }

        curCtx.font = getRunCss(r);
        curCtx.fillStyle = r.color || '#1a1a1a';
        curCtx.textBaseline = 'top';
        curCtx.fillText(tk.word, x, yPos);

        if (r.underline && tk.word.trim()) {
          curCtx.strokeStyle = r.color || '#1a1a1a';
          curCtx.lineWidth = Math.max(0.7, rSize * 0.065);
          curCtx.beginPath();
          curCtx.moveTo(x, yPos + rSize + 1);
          curCtx.lineTo(x + w, yPos + rSize + 1);
          curCtx.stroke();
        }
        if (r.strike && tk.word.trim()) {
          curCtx.strokeStyle = r.color || '#1a1a1a';
          curCtx.lineWidth = Math.max(0.7, rSize * 0.065);
          curCtx.beginPath();
          curCtx.moveTo(x, yPos + rSize * 0.55);
          curCtx.lineTo(x + w, yPos + rSize * 0.55);
          curCtx.stroke();
        }
        if (r.href && tk.word.trim()) {
          curPage.links.push({ xPt: x, yPt: yPos, wPt: w, hPt: lineH, url: r.href });
        }
        const safeAscii = sanitizeWinAnsi(tk.word);
        if (safeAscii && safeAscii.trim()) {
          curPage.invisibleText.push({
            text: safeAscii,
            xPt: x,
            yPt: yPos + rSize,
            size: rSize,
            fontKind: classifyPdfFallbackFont(r.fontFamily),
            bold: r.bold,
            italic: r.italic,
          });
        }
        x += w;
      });
      cursorY += lineH;
      lineTokens = [];
      lineW = 0;
    };

    for (const tk of tokens) {
      if (tk.isNewline) {
        flushLine();
        continue;
      }
      curCtx.font = getRunCss(tk.run);
      const w = curCtx.measureText(tk.word).width;
      if (lineW + w > availW && lineTokens.length > 0 && tk.word.trim()) {
        flushLine();
        if (!tk.word.trim()) continue;
      }
      lineTokens.push(tk);
      lineW += w;
    }
    flushLine();
    cursorY += spaceAfter;
  }

  options?.onProgress?.(88, 'Packaging PDF with clickable links & searchable text...');
  const pdfDoc = await PDFDocument.create();
  const pdfFonts = {
    helvetica: {
      normal: await pdfDoc.embedFont(StandardFonts.Helvetica),
      bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
      italic: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
      boldItalic: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
    },
    times: {
      normal: await pdfDoc.embedFont(StandardFonts.TimesRoman),
      bold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
      italic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
      boldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
    },
    courier: {
      normal: await pdfDoc.embedFont(StandardFonts.Courier),
      bold: await pdfDoc.embedFont(StandardFonts.CourierBold),
      italic: await pdfDoc.embedFont(StandardFonts.CourierOblique),
      boldItalic: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
    },
  };

  for (const rec of pageRecords) {
    const pdfPage = pdfDoc.addPage([pageW, pageH]);
    const pngBytes = dataUrlToUint8(rec.canvas.toDataURL('image/png'));
    const embedded = await pdfDoc.embedPng(pngBytes);
    pdfPage.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });

    // Searchable text layer preserving font family classification & style
    for (const it of rec.invisibleText) {
      const fam = pdfFonts[it.fontKind];
      const f =
        it.bold && it.italic
          ? fam.boldItalic
          : it.bold
          ? fam.bold
          : it.italic
          ? fam.italic
          : fam.normal;
      pdfPage.drawText(it.text, {
        x: it.xPt,
        y: Math.max(2, pageH - it.yPt),
        size: it.size,
        font: f,
        color: rgb(0, 0, 0),
        opacity: 0,
      });
    }

    // Clickable link annotations
    for (const lnk of rec.links) {
      const linkAnnot = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [lnk.xPt, pageH - lnk.yPt - lnk.hPt, lnk.xPt + lnk.wPt, pageH - lnk.yPt],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(lnk.url) },
      });
      const annots = pdfPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (annots) annots.push(pdfDoc.context.register(linkAnnot));
      else pdfPage.node.set(PDFName.of('Annots'), pdfDoc.context.obj([pdfDoc.context.register(linkAnnot)]));
    }
  }

  options?.onProgress?.(100, 'Done!');
  const pdfBytes = await pdfDoc.save();
  return { pdfBytes, htmlPreview };
}
