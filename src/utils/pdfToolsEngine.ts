import * as pdfjsLib from 'pdfjs-dist';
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
import { loadPdfDocument } from './pdfEngine';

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
              size: Math.max(14, Math.min(72, Math.round(sp.fontSizePt * 2))),
              font: sp.fontFamilyLabel || 'Calibri',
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
  options?.onProgress?.(18, 'Parsing Word (.docx) formatting, links, images & bullets...');
  const { value: htmlPreview } = await mammoth.convertToHtml({ arrayBuffer });
  const blocks = parseMammothHtmlRich(htmlPreview);

  const pageW = options?.pageSize === 'letter' ? 612 : 595.28;
  const pageH = options?.pageSize === 'letter' ? 792 : 841.89;
  const scale = 2.5;
  const margin = 52;
  const maxLineW = pageW - margin * 2;
  const fontStack = 'Calibri, "Segoe UI", Arial, "Segoe UI Emoji", "Apple Color Emoji", sans-serif';

  interface PageCanvasRecord {
    canvas: HTMLCanvasElement;
    links: Array<{ xPt: number; yPt: number; wPt: number; hPt: number; url: string }>;
    invisibleText: Array<{ text: string; xPt: number; yPt: number; size: number }>;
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
      const rowH = 24;
      ensureSpace(rowH + 4);
      blk.cells.forEach((cellRuns, cIdx) => {
        const cx = margin + cIdx * colW;
        curCtx.strokeStyle = '#CCCCCC';
        curCtx.lineWidth = 0.8;
        curCtx.strokeRect(cx, cursorY, colW, rowH);
        const cellText = cellRuns.map((r) => r.text).join('').trim();
        const isBold = cellRuns.some((r) => r.bold);
        curCtx.font = `${isBold ? '700 ' : '400 '}10.5px ${fontStack}`;
        curCtx.fillStyle = '#1a1a1a';
        curCtx.textBaseline = 'top';
        curCtx.fillText(cellText, cx + 6, cursorY + 6, colW - 12);
      });
      cursorY += rowH;
      continue;
    }

    const fontSize = blk.kind === 'h1' ? 20 : blk.kind === 'h2' ? 16 : blk.kind === 'h3' ? 13.5 : 11;
    const lineH = fontSize * 1.44;
    const spaceAfter = blk.kind.startsWith('h') ? 9 : 6;
    const startX = blk.kind === 'li' ? margin + 16 : margin;
    const availW = blk.kind === 'li' ? maxLineW - 16 : maxLineW;

    const runs: WordRun[] = blk.listPrefix
      ? [{ text: blk.listPrefix, bold: true, italic: false, underline: false, strike: false, color: '#1a1a1a' }, ...blk.runs]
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
      ensureSpace(lineH);
      let x = startX;
      for (const tk of lineTokens) {
        const r = tk.run;
        curCtx.font = `${r.italic ? 'italic ' : ''}${r.bold ? '700 ' : '400 '}${fontSize}px ${fontStack}`;
        curCtx.fillStyle = r.color || '#1a1a1a';
        curCtx.textBaseline = 'top';
        curCtx.fillText(tk.word, x, cursorY);
        const w = curCtx.measureText(tk.word).width;

        if (r.underline) {
          curCtx.strokeStyle = r.color || '#1a1a1a';
          curCtx.lineWidth = 0.8;
          curCtx.beginPath();
          curCtx.moveTo(x, cursorY + fontSize + 1);
          curCtx.lineTo(x + w, cursorY + fontSize + 1);
          curCtx.stroke();
        }
        if (r.strike) {
          curCtx.strokeStyle = r.color || '#1a1a1a';
          curCtx.lineWidth = 0.8;
          curCtx.beginPath();
          curCtx.moveTo(x, cursorY + fontSize * 0.55);
          curCtx.lineTo(x + w, cursorY + fontSize * 0.55);
          curCtx.stroke();
        }
        if (r.href) {
          curPage.links.push({ xPt: x, yPt: cursorY, wPt: w, hPt: lineH, url: r.href });
        }
        const safeAscii = sanitizeWinAnsi(tk.word);
        if (safeAscii) {
          curPage.invisibleText.push({ text: safeAscii, xPt: x, yPt: cursorY + fontSize, size: fontSize });
        }
        x += w;
      }
      cursorY += lineH;
      lineTokens = [];
      lineW = 0;
    };

    for (const tk of tokens) {
      if (tk.isNewline) {
        flushLine();
        continue;
      }
      const r = tk.run;
      curCtx.font = `${r.italic ? 'italic ' : ''}${r.bold ? '700 ' : '400 '}${fontSize}px ${fontStack}`;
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
  const stdFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const rec of pageRecords) {
    const pdfPage = pdfDoc.addPage([pageW, pageH]);
    const pngBytes = dataUrlToUint8(rec.canvas.toDataURL('image/png'));
    const embedded = await pdfDoc.embedPng(pngBytes);
    pdfPage.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });

    // Searchable text layer
    for (const it of rec.invisibleText) {
      pdfPage.drawText(it.text, {
        x: it.xPt,
        y: Math.max(2, pageH - it.yPt),
        size: it.size,
        font: stdFont,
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
