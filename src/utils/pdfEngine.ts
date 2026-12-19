import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  PDFDocument,
  PDFDict,
  PDFNumber,
  StandardFonts,
  rgb,
  degrees,
  PDFName,
  PDFString,
  PDFArray,
} from 'pdf-lib';
import {
  AttachmentItem,
  EditorElement,
  ExtractedTextSpan,
  FontOption,
  PdfPageData,
  TextOverlayElement,
} from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function mapFontNameToMeta(fontName: string, styleFamily?: string): {
  label: string;
  css: string;
  bold: boolean;
  italic: boolean;
} {
  const cleanName = (fontName || '').replace(/^[A-Z]{6}\+/, '');
  const raw = `${cleanName} ${styleFamily || ''}`.toLowerCase();
  const normalized = raw.replace(/[^a-z0-9]/g, '');
  const bold = /bold|black|heavy|semibold|demi|bd\b|-b\b/.test(raw);
  const italic = /italic|oblique|slant|-i\b/.test(raw);

  if (normalized.includes('consolas')) {
    return { label: 'Consolas', css: "Consolas, 'Courier New', monospace", bold, italic };
  }
  if (raw.includes('courier') || raw.includes('mono') || raw.includes('typewriter')) {
    return { label: 'Courier New', css: "'Courier New', Courier, monospace", bold, italic };
  }
  if (raw.includes('georgia')) {
    return { label: 'Georgia', css: "Georgia, 'DejaVu Serif', serif", bold, italic };
  }
  if (raw.includes('cambria') || raw.includes('caladea')) {
    return { label: 'Cambria', css: "Cambria, Georgia, serif", bold, italic };
  }
  if (raw.includes('garamond')) {
    return { label: 'Garamond', css: "Garamond, 'Times New Roman', serif", bold, italic };
  }
  if (raw.includes('palatino') || raw.includes('bookantiqua') || raw.includes('book antiqua')) {
    return { label: 'Palatino Linotype', css: "'Palatino Linotype', Palatino, Georgia, serif", bold, italic };
  }
  if (raw.includes('times') || raw.includes('nimbusroman') || (raw.includes('serif') && !raw.includes('sans') && !raw.includes('dejavu'))) {
    return { label: 'Times New Roman', css: "'Times New Roman', Times, serif", bold, italic };
  }
  if (raw.includes('dejavu serif') || raw.includes('dejavuserif')) {
    return { label: 'Georgia', css: "'DejaVu Serif', Georgia, serif", bold, italic };
  }
  if (raw.includes('verdana')) {
    return { label: 'Verdana', css: "Verdana, Geneva, sans-serif", bold, italic };
  }
  if (raw.includes('tahoma')) {
    return { label: 'Tahoma', css: "Tahoma, Geneva, sans-serif", bold, italic };
  }
  if (raw.includes('trebuchet')) {
    return { label: 'Trebuchet MS', css: "'Trebuchet MS', Helvetica, sans-serif", bold, italic };
  }
  if (normalized.includes('segoeui') || raw.includes('segoe ui')) {
    return { label: 'Segoe UI', css: "'Segoe UI', Tahoma, Geneva, sans-serif", bold, italic };
  }
  if (raw.includes('calibri') || raw.includes('carlito')) {
    return { label: 'Calibri', css: "Calibri, 'Carlito', sans-serif", bold, italic };
  }
  if (normalized.includes('arialblack') || raw.includes('arial black') || raw.includes('arial-black')) {
    return { label: 'Arial Black', css: "'Arial Black', Arial, sans-serif", bold: true, italic };
  }
  if (raw.includes('arial') || raw.includes('liberation sans') || raw.includes('arimo')) {
    return { label: 'Arial', css: "Arial, 'Arimo', 'Liberation Sans', sans-serif", bold, italic };
  }
  if (raw.includes('roboto')) {
    return { label: 'Roboto', css: "Roboto, Arial, sans-serif", bold, italic };
  }
  if (normalized.includes('opensans') || raw.includes('open sans')) {
    return { label: 'Open Sans', css: "'Open Sans', Arial, sans-serif", bold, italic };
  }
  if (raw.includes('lato')) {
    return { label: 'Lato', css: "Lato, Arial, sans-serif", bold, italic };
  }
  if (raw.includes('poppins')) {
    return { label: 'Poppins', css: "Poppins, Arial, sans-serif", bold, italic };
  }
  if (raw.includes('montserrat')) {
    return { label: 'Montserrat', css: "Montserrat, Arial, sans-serif", bold, italic };
  }
  if (raw.includes('comic')) {
    return { label: 'Comic Sans MS', css: "'Comic Sans MS', cursive, sans-serif", bold, italic };
  }
  if (raw.includes('impact')) {
    return { label: 'Impact', css: "Impact, Charcoal, sans-serif", bold, italic };
  }
  if (raw.includes('helvetica') || raw.includes('sans-serif') || raw.includes('sans')) {
    return {
      label: 'Helvetica',
      css: "'Helvetica Neue', Helvetica, Arial, sans-serif",
      bold,
      italic,
    };
  }
  const rawCandidate = cleanName.split(/[-,]/)[0]?.replace(/MT$|PSMT$|PS$/i, '').trim() || '';
  const isSyntheticId = /^(g_d\d+_f\d+|f\d+|font\d+)$/i.test(rawCandidate);
  const fallbackName = !rawCandidate || isSyntheticId ? 'Arial' : rawCandidate;
  return {
    label: fallbackName,
    css: `'${fallbackName}', Arial, sans-serif`,
    bold,
    italic,
  };
}

export function mapPdfFontToWordFont(label: string, rawName?: string): string {
  const probe = `${label || ''} ${rawName || ''}`.toLowerCase();
  if (probe.includes('consolas')) return 'Consolas';
  if (probe.includes('courier') || probe.includes('mono')) return 'Courier New';
  if (probe.includes('times') || probe.includes('nimbus roman')) return 'Times New Roman';
  if (probe.includes('georgia') || probe.includes('dejavu serif')) return 'Georgia';
  if (probe.includes('cambria') || probe.includes('caladea')) return 'Cambria';
  if (probe.includes('garamond')) return 'Garamond';
  if (probe.includes('palatino')) return 'Palatino Linotype';
  if (probe.includes('verdana')) return 'Verdana';
  if (probe.includes('tahoma')) return 'Tahoma';
  if (probe.includes('trebuchet')) return 'Trebuchet MS';
  if (probe.includes('segoe')) return 'Segoe UI';
  if (probe.includes('calibri') || probe.includes('carlito')) return 'Calibri';
  if (probe.includes('roboto')) return 'Roboto';
  if (probe.includes('open sans') || probe.includes('opensans')) return 'Open Sans';
  if (probe.includes('lato')) return 'Lato';
  if (probe.includes('poppins')) return 'Poppins';
  if (probe.includes('montserrat')) return 'Montserrat';
  if (probe.includes('comic')) return 'Comic Sans MS';
  if (probe.includes('impact')) return 'Impact';
  if (probe.includes('helvetica') || probe.includes('arial') || probe.includes('arimo') || probe.includes('liberation sans') || probe.includes('sans')) {
    return 'Arial';
  }
  const cleanLabel = (label || '').replace(/^[A-Z]{6}\+/, '').split(/[-,]/)[0]?.trim() || '';
  if (!cleanLabel || /^(g_d\d+_f\d+|f\d+|font\d+)$/i.test(cleanLabel)) return 'Arial';
  return cleanLabel;
}

function sampleSpanColorsAndBold(
  img: ImageData | null,
  xPt: number,
  yPt: number,
  widthPt: number,
  heightPt: number,
  fontSizePt: number,
  scale: number
): { color: string; bgColor: string; boldFromPixels: boolean } {
  if (!img || widthPt <= 0.5 || heightPt <= 0.5) {
    return { color: '#000000', bgColor: '#FFFFFF', boldFromPixels: false };
  }
  const w = img.width;
  const h = img.height;
  const data = img.data;
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');

  // 1. Sample true background across horizontal mid-band & left/right margins (avoids top/bottom table border grey anti-aliasing)
  const bgProbePts: Array<[number, number]> = [];
  const xStart = Math.max(0, Math.floor(xPt * scale));
  const xEnd = Math.min(w - 1, Math.ceil((xPt + widthPt) * scale));
  const xLeftOut = Math.max(0, Math.floor((xPt - 2.5) * scale));
  const xRightOut = Math.min(w - 1, Math.ceil((xPt + widthPt + 2.5) * scale));
  const yMid1 = Math.min(h - 1, Math.max(0, Math.floor((yPt + heightPt * 0.35) * scale)));
  const yMid2 = Math.min(h - 1, Math.max(0, Math.floor((yPt + heightPt * 0.62) * scale)));

  for (let i = 0; i <= 10; i++) {
    const rx = Math.min(w - 1, Math.max(0, Math.floor(xStart + ((xEnd - xStart) * i) / 10)));
    bgProbePts.push([rx, yMid1], [rx, yMid2]);
  }
  bgProbePts.push([xLeftOut, yMid1], [xLeftOut, yMid2], [xRightOut, yMid1], [xRightOut, yMid2]);

  const bgSamples: Array<{ r: number; g: number; b: number; lum: number }> = [];
  for (const [bx, by] of bgProbePts) {
    const idx = (by * w + bx) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    bgSamples.push({ r, g, b, lum: 0.299 * r + 0.587 * g + 0.114 * b });
  }
  bgSamples.sort((a, b) => a.lum - b.lum);
  const nonInk = bgSamples.filter((s) => s.lum > 75);
  const pool = nonInk.length >= 3 ? nonInk : bgSamples;
  const bgPick = pool[Math.floor(pool.length * 0.55)];
  const hasPureWhite = bgSamples.some((s) => s.r > 246 && s.g > 246 && s.b > 246);
  const bgR = bgPick.r;
  const bgG = bgPick.g;
  const bgB = bgPick.b;
  const bgLum = bgPick.lum;
  const bgSpread = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);
  const isNeutralGreyWithWhite = hasPureWhite && bgSpread < 10 && bgLum > 120;
  const bgColor =
    isNeutralGreyWithWhite || (bgR > 242 && bgG > 242 && bgB > 242 && bgSpread < 5)
      ? '#FFFFFF'
      : `#${toHex(bgR)}${toHex(bgG)}${toHex(bgB)}`.toUpperCase();

  // 2. Scan inner glyph band for ink color + stroke thickness (boldness)
  const px0 = Math.max(0, Math.floor((xPt + Math.min(0.8, widthPt * 0.05)) * scale));
  const px1 = Math.min(w - 1, Math.ceil((xPt + widthPt - Math.min(0.5, widthPt * 0.03)) * scale));
  const py0 = Math.max(0, Math.floor((yPt + heightPt * 0.16) * scale));
  const py1 = Math.min(h - 1, Math.ceil((yPt + heightPt * 0.82) * scale));
  if (px1 <= px0 || py1 <= py0) {
    return { color: bgLum < 95 ? '#FFFFFF' : '#000000', bgColor, boldFromPixels: false };
  }

  const stepX = Math.max(1, Math.floor((px1 - px0) / 48));
  const stepY = Math.max(1, Math.floor((py1 - py0) / 14));
  const candidates: Array<{ r: number; g: number; b: number; dist: number }> = [];

  for (let py = py0; py <= py1; py += stepY) {
    for (let px = px0; px <= px1; px += stepX) {
      const idx = (py * w + px) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // On light/mid backgrounds (paper, cream, light blue, pink), ink cannot be pure white
      if (bgLum > 110 && lum > bgLum + 18 && bgLum < 235) continue;
      if (bgLum > 200 && lum > 220) continue;
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist > 45) {
        candidates.push({ r, g, b, dist });
      }
    }
  }

  let color = bgLum < 95 ? '#FFFFFF' : '#000000';
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.dist - a.dist);
    const topCount = Math.max(1, Math.min(candidates.length, Math.ceil(candidates.length * 0.08)));
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let k = 0; k < topCount; k++) {
      sr += candidates[k].r;
      sg += candidates[k].g;
      sb += candidates[k].b;
    }
    const r = Math.round(sr / topCount);
    const g = Math.round(sg / topCount);
    const b = Math.round(sb / topCount);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (r < 75 && g < 75 && b < 75 && spread < 20) color = '#000000';
    else if (r > 232 && g > 232 && b > 232 && spread < 18 && bgLum < 120) color = '#FFFFFF';
    else color = `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
  }

  // 3. Detect bold strokes directly from horizontal ink run widths (catches subset bold fonts like Arial-Black)
  let totalRuns = 0;
  let totalRunPx = 0;
  const bandRows = [
    Math.floor(py0 + (py1 - py0) * 0.35),
    Math.floor(py0 + (py1 - py0) * 0.52),
    Math.floor(py0 + (py1 - py0) * 0.68),
  ];
  const sampleEndPx = Math.min(px1, px0 + Math.round(140 * scale));
  for (const ry of bandRows) {
    let runLen = 0;
    for (let px = px0; px <= sampleEndPx; px++) {
      const idx = (ry * w + px) * 4;
      const dr = data[idx] - bgR;
      const dg = data[idx + 1] - bgG;
      const db = data[idx + 2] - bgB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist > 95) {
        runLen++;
      } else if (runLen > 0) {
        if (runLen < fontSizePt * scale * 0.75) {
          totalRuns++;
          totalRunPx += Math.max(0.5, runLen - (fontSizePt < 10 ? 0.75 : 0.4));
        }
        runLen = 0;
      }
    }
    if (runLen > 0 && runLen < fontSizePt * scale * 0.75) {
      totalRuns++;
      totalRunPx += Math.max(0.5, runLen - (fontSizePt < 10 ? 0.75 : 0.4));
    }
  }
  const avgRunRatio = totalRuns >= 4 ? (totalRunPx / totalRuns) / Math.max(4, fontSizePt * scale) : 0;
  const boldFromPixels = avgRunRatio >= 0.21;

  return { color, bgColor, boldFromPixels };
}

interface PdfFontCatalogEntry {
  baseFont: string;
  ascentRatio?: number;
  descentRatio?: number;
  bold: boolean;
  italic: boolean;
}

async function extractPdfFontCatalog(bytes: Uint8Array): Promise<PdfFontCatalogEntry[]> {
  const entries: PdfFontCatalogEntry[] = [];
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFDict)) continue;
      const type = obj.get(PDFName.of('Type'))?.toString();
      if (type !== '/Font') continue;
      const baseFontRaw = obj.get(PDFName.of('BaseFont'))?.toString() || '';
      const baseFont = baseFontRaw.replace(/^\//, '').replace(/^[A-Z]{6}\+/, '');
      if (!baseFont) continue;

      const fdObj = obj.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
      const ascObj = fdObj?.lookupMaybe(PDFName.of('Ascent'), PDFNumber);
      const descObj = fdObj?.lookupMaybe(PDFName.of('Descent'), PDFNumber);
      const wtObj = fdObj?.lookupMaybe(PDFName.of('FontWeight'), PDFNumber);
      const flagsObj = fdObj?.lookupMaybe(PDFName.of('Flags'), PDFNumber);
      const italicAngleObj = fdObj?.lookupMaybe(PDFName.of('ItalicAngle'), PDFNumber);

      const flags = flagsObj ? flagsObj.asNumber() : 0;
      const weight = wtObj ? wtObj.asNumber() : 400;
      const italicAngle = italicAngleObj ? italicAngleObj.asNumber() : 0;
      const rawLower = baseFont.toLowerCase();
      const bold =
        weight >= 600 ||
        (flags & 0x40000) !== 0 ||
        /bold|black|heavy|semibold|demi|medi|bd\b|-b\b/.test(rawLower);
      const italic =
        italicAngle !== 0 ||
        (flags & 0x40) !== 0 ||
        /italic|oblique|slant|-i\b/.test(rawLower);

      entries.push({
        baseFont,
        ascentRatio: ascObj ? ascObj.asNumber() / 1000 : undefined,
        descentRatio: descObj ? descObj.asNumber() / 1000 : undefined,
        bold,
        italic,
      });
    }
  } catch {
    // ignore exotic PDFs
  }
  return entries;
}

export async function loadPdfDocument(bytes: Uint8Array): Promise<{
  pages: PdfPageData[];
  documentFonts: FontOption[];
}> {
  // Copy bytes because pdfjs transfers the buffer to worker
  const bufferCopy = bytes.slice();
  const [pdf, pdfFontCatalog] = await Promise.all([
    pdfjsLib.getDocument({ data: bufferCopy }).promise,
    extractPdfFontCatalog(bytes),
  ]);

  const pages: PdfPageData[] = [];
  const docFontMap = new Map<string, FontOption>();

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport1 = page.getViewport({ scale: 1 });
    const renderScale = 2.5;
    const viewport2 = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport2.width);
    canvas.height = Math.floor(viewport2.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: viewport2, canvas }).promise;
    const renderDataUrl = canvas.toDataURL('image/png');
    const pagePixels = ctx.getImageData(0, 0, canvas.width, canvas.height);

    // Extract text spans for direct click-to-edit
    const textContent = await page.getTextContent();
    const styles = (textContent.styles || {}) as Record<string, { fontFamily?: string }>;
    const rawSpans: ExtractedTextSpan[] = [];

    for (let idx = 0; idx < textContent.items.length; idx++) {
      const item = textContent.items[idx] as unknown as {
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
        fontName?: string;
      };
      if (!item.str || !item.str.trim() || !item.transform) continue;

      const tx = pdfjsLib.Util.transform(viewport1.transform, item.transform);
      const fontSizePt = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || item.height || 12);
      const baselineY = tx[5];
      const xPt = tx[4];
      const heightPt = fontSizePt * 1.05;
      const styleObj = item.fontName
        ? (styles[item.fontName] as { fontFamily?: string; ascent?: number; descent?: number })
        : undefined;
      const ascentRatio =
        styleObj?.ascent && styleObj.ascent > 0.5 && styleObj.ascent < 1.15
          ? styleObj.ascent
          : 0.78;
      const yPt = baselineY - fontSizePt * ascentRatio;
      const widthPt = Math.max(6, item.width || item.str.length * fontSizePt * 0.52);
      let realFontName = item.fontName || '';
      let loadedFontCssPrefix = '';
      let objBold = false;
      let objItalic = false;

      if (item.fontName && page.commonObjs.has(item.fontName)) {
        try {
          const fObj = page.commonObjs.get(item.fontName) as {
            name?: string;
            loadedName?: string;
            missingFile?: boolean;
            systemFontInfo?: { css?: string };
            fallbackName?: string;
            bold?: boolean;
            black?: boolean;
            italic?: boolean;
          };
          if (fObj?.name) realFontName = fObj.name;
          if (fObj?.systemFontInfo?.css) {
            const cleanedCss = fObj.systemFontInfo.css
              .split(',')
              .map((s) => s.trim())
              .filter((s) => s && !/^['"]?(g_d\d+_s?f\d+|f\d+)['"]?$/i.test(s))
              .join(', ');
            if (cleanedCss) loadedFontCssPrefix = `${cleanedCss}, `;
          } else if (
            fObj?.loadedName &&
            !fObj?.missingFile &&
            !/^(g_d\d+_s?f\d+|f\d+|font\d+)$/i.test(fObj.loadedName)
          ) {
            loadedFontCssPrefix = `'${fObj.loadedName}', `;
          }
          if (fObj?.bold || fObj?.black) objBold = true;
          if (fObj?.italic) objItalic = true;
        } catch {
          // ignore if not resolved
        }
      }

      // Recover real PDF BaseFont name/weight/italic from pdf-lib catalog when PDF.js uses synthetic IDs
      if (/^(g_d\d+_s?f\d+|f\d+|font\d+)$/i.test(realFontName) && styleObj?.ascent) {
        const wantFam = (styleObj.fontFamily || '').toLowerCase();
        const isFontSerif = (bf: string) => /times|roman|georgia|cambria|garamond|palatino|serif/i.test(bf) && !/sans/i.test(bf);
        const isFontMono = (bf: string) => /courier|consolas|mono|typewriter/i.test(bf);

        let bestMatch: PdfFontCatalogEntry | null = null;
        let bestDiff = Infinity;
        for (const c of pdfFontCatalog) {
          if (c.ascentRatio === undefined) continue;
          if (wantFam === 'serif' && !isFontSerif(c.baseFont)) continue;
          if (wantFam === 'sans-serif' && (isFontSerif(c.baseFont) || isFontMono(c.baseFont))) continue;
          if (wantFam === 'monospace' && !isFontMono(c.baseFont)) continue;
          const ascDiff = Math.abs(c.ascentRatio - styleObj.ascent);
          const descDiff =
            c.descentRatio !== undefined && styleObj.descent !== undefined
              ? Math.abs(c.descentRatio - styleObj.descent)
              : 0;
          if (ascDiff <= 0.03 && descDiff <= 0.03) {
            const totalDiff = ascDiff + descDiff;
            if (totalDiff < bestDiff) {
              bestDiff = totalDiff;
              bestMatch = c;
            }
          }
        }
        if (bestMatch) {
          realFontName = bestMatch.baseFont;
          if (bestMatch.bold) objBold = true;
          if (bestMatch.italic) objItalic = true;
        }
      }

      const sampled = sampleSpanColorsAndBold(
        pagePixels,
        xPt,
        yPt,
        widthPt,
        Math.max(heightPt, fontSizePt * 1.05),
        fontSizePt,
        renderScale
      );
      const hasResolvedRealFont =
        Boolean(realFontName) && !/^(g_d\d+_s?f\d+|f\d+|font\d+)$/i.test(realFontName);
      const meta = mapFontNameToMeta(realFontName, styleObj?.fontFamily);
      const finalBold = hasResolvedRealFont
        ? meta.bold || objBold
        : meta.bold || objBold || sampled.boldFromPixels || Boolean(styleObj?.ascent && styleObj.ascent > 1.03);
      const finalItalic = meta.italic || objItalic;
      const finalCss = loadedFontCssPrefix ? `${loadedFontCssPrefix}${meta.css}` : meta.css;

      if (!docFontMap.has(meta.label)) {
        docFontMap.set(meta.label, {
          label: meta.label,
          css: finalCss,
          isDocumentFont: true,
        });
      }

      rawSpans.push({
        id: `span-${i}-${idx}`,
        text: item.str,
        xPt,
        yPt,
        baselineYPt: baselineY,
        widthPt,
        heightPt: Math.max(heightPt, fontSizePt * 1.05),
        fontSizePt: Math.round(fontSizePt * 100) / 100,
        fontName: realFontName || meta.label,
        fontFamilyLabel: meta.label,
        fontCss: finalCss,
        bold: finalBold,
        italic: finalItalic,
        color: sampled.color,
        bgColor: sampled.bgColor,
      });
    }

    // Merge contiguous spans on the same line ONLY when font, weight, italic, color, script direction, and font size match
    const hasRtlScript = (t: string) => /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(t);
    rawSpans.sort((a, b) => (Math.abs(a.yPt - b.yPt) < 4 ? a.xPt - b.xPt : a.yPt - b.yPt));
    const merged: ExtractedTextSpan[] = [];
    for (const sp of rawSpans) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        hasRtlScript(prev.text) === hasRtlScript(sp.text) &&
        Math.abs(prev.yPt - sp.yPt) <= Math.max(2.5, prev.fontSizePt * 0.3) &&
        Math.abs(prev.fontSizePt - sp.fontSizePt) <= 0.35 &&
        prev.bold === sp.bold &&
        prev.italic === sp.italic &&
        prev.color === sp.color &&
        prev.fontName === sp.fontName &&
        sp.xPt - (prev.xPt + prev.widthPt) >= -4 &&
        sp.xPt - (prev.xPt + prev.widthPt) <= prev.fontSizePt * 0.72
      ) {
        const gap = sp.xPt - (prev.xPt + prev.widthPt);
        const spacer = gap > prev.fontSizePt * 0.18 && !prev.text.endsWith(' ') && !sp.text.startsWith(' ') ? ' ' : '';
        prev.text = prev.text + spacer + sp.text;
        prev.widthPt = Math.max(prev.widthPt, sp.xPt + sp.widthPt - prev.xPt);
        prev.heightPt = Math.max(prev.heightPt, sp.heightPt);
      } else {
        merged.push({ ...sp });
      }
    }

    // Compute horizontal scaleX and exact CSS baseline offset at 48px reference size
    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    for (const sp of merged) {
      if (measureCtx && sp.text.length > 0) {
        const refSize = 48;
        const mScale = refSize / sp.fontSizePt;
        measureCtx.font = `${sp.italic ? 'italic ' : ''}${sp.bold ? '700 ' : '400 '}${refSize}px ${sp.fontCss}`;
        const metrics = measureCtx.measureText(sp.text);
        if (metrics.fontBoundingBoxAscent > 0) {
          const boxH = metrics.fontBoundingBoxAscent + (metrics.fontBoundingBoxDescent || 0);
          const halfLeading = (refSize * 1.05 - boxH) / 2;
          sp.cssBaselineRatio = Math.round(((metrics.fontBoundingBoxAscent + halfLeading) / refSize) * 1000) / 1000;
        }
        if (sp.text.length > 1 && sp.widthPt > 8) {
          const domW = metrics.width / mScale;
          if (domW > 0) {
            const ratio = sp.widthPt / domW;
            if (ratio >= 0.72 && ratio <= 1.25 && Math.abs(ratio - 1) > 0.008) {
              sp.scaleX = Math.round(ratio * 1000) / 1000;
            }
          }
        }
      }
    }

    pages.push({
      id: `page-${i}-${Math.random().toString(36).slice(2, 7)}`,
      sourcePageIndex: i - 1,
      widthPt: viewport1.width,
      heightPt: viewport1.height,
      rotation: 0,
      zoom: 1,
      renderDataUrl,
      renderWidth: canvas.width,
      renderHeight: canvas.height,
      extractedSpans: merged,
    });
  }

  return {
    pages,
    documentFonts: Array.from(docFontMap.values()),
  };
}

export function createBlankPdfPage(): PdfPageData {
  return {
    id: `page-blank-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sourcePageIndex: null,
    widthPt: 612,
    heightPt: 792,
    rotation: 0,
    zoom: 1,
    renderDataUrl: null,
    renderWidth: 1224,
    renderHeight: 1584,
    extractedSpans: [],
  };
}

function hexToRgbValues(hex: string): { r: number; g: number; b: number } | null {
  if (!hex || hex === 'transparent' || hex === 'none') return null;
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return { r, g, b };
  }
  return { r: 0, g: 0, b: 0 };
}

function dataUrlToUint8Array(dataUrl: string): { bytes: Uint8Array; isPng: boolean } {
  const [header, b64] = dataUrl.split(',');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const isPng = header.includes('image/png');
  return { bytes, isPng };
}

async function svgDataUrlToPngBytes(dataUrl: string, w = 400, h = 140): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      const pngUrl = canvas.toDataURL('image/png');
      resolve(dataUrlToUint8Array(pngUrl).bytes);
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

function renderTextToPngBytes(el: TextOverlayElement): {
  bytes: Uint8Array;
  widthPt: number;
  heightPt: number;
  baselineFromTopPt: number;
} {
  const scale = 6;
  const lines = (el.text || '').split('\n');
  const fontSizePx = el.fontSizePt * scale;
  const lineHeightPx = fontSizePx * 1.2;
  const fontWeight = el.bold ? '700' : '400';
  const fontStyle = el.italic ? 'italic' : 'normal';
  const sx = el.scaleX || 1;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = `${fontStyle} ${fontWeight} ${fontSizePx}px ${el.fontCss}`;
  let maxW = Math.max(el.widthPt * scale, 20);
  for (const line of lines) {
    maxW = Math.max(maxW, mCtx.measureText(line).width * sx + 12);
  }
  const topOffsetPx = fontSizePx * 0.88;
  const descenderPx = fontSizePx * 0.25;
  const totalH = Math.max(topOffsetPx + (lines.length - 1) * lineHeightPx + descenderPx + 4, el.heightPt * scale);

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(maxW);
  canvas.height = Math.ceil(totalH);
  const ctx = canvas.getContext('2d')!;
  ctx.font = `${fontStyle} ${fontWeight} ${fontSizePx}px ${el.fontCss}`;
  ctx.fillStyle = el.color === 'transparent' ? '#000000' : el.color;
  ctx.textBaseline = 'alphabetic';

  lines.forEach((line, idx) => {
    ctx.save();
    let drawX = 0;
    const lw = ctx.measureText(line).width * sx;
    if (el.align === 'right') {
      drawX = Math.max(0, canvas.width - lw);
    }
    ctx.translate(drawX, topOffsetPx + idx * lineHeightPx);
    if (sx !== 1) ctx.scale(sx, 1);
    ctx.fillText(line, 0, 0);
    ctx.restore();
  });

  const pngUrl = canvas.toDataURL('image/png');
  return {
    bytes: dataUrlToUint8Array(pngUrl).bytes,
    widthPt: canvas.width / scale,
    heightPt: canvas.height / scale,
    baselineFromTopPt: topOffsetPx / scale,
  };
}

function isStandardPdfFont(label: string): 'helvetica' | 'times' | 'courier' | null {
  const low = (label || '').toLowerCase();
  if (low.includes('courier') || low.includes('consolas') || low.includes('mono')) return 'courier';
  if (low.includes('times') || low.includes('liberation serif')) return 'times';
  if (low.includes('helvetica') || low.includes('arial') || low.includes('arimo') || low.includes('liberation sans')) {
    return 'helvetica';
  }
  return null;
}

export async function exportEditedPdf(params: {
  sourcePdfBytes: Uint8Array | null;
  pages: PdfPageData[];
  elements: EditorElement[];
  attachments: AttachmentItem[];
}): Promise<Uint8Array> {
  const { sourcePdfBytes, pages, elements, attachments } = params;

  const pdfDoc = await PDFDocument.create();
  const srcDoc = sourcePdfBytes ? await PDFDocument.load(sourcePdfBytes) : null;

  const fonts = {
    helvetica: await pdfDoc.embedFont(StandardFonts.Helvetica),
    helveticaBold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    helveticaOblique: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
    helveticaBoldOblique: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
    times: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    timesBold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    timesItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
    timesBoldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
    courier: await pdfDoc.embedFont(StandardFonts.Courier),
    courierBold: await pdfDoc.embedFont(StandardFonts.CourierBold),
    courierOblique: await pdfDoc.embedFont(StandardFonts.CourierOblique),
    courierBoldOblique: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
  };

  const form = pdfDoc.getForm();
  const createdPages = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const p = pages[pIdx];
    let pdfPage;
    if (srcDoc && p.sourcePageIndex !== null && p.sourcePageIndex < srcDoc.getPageCount()) {
      const [copied] = await pdfDoc.copyPages(srcDoc, [p.sourcePageIndex]);
      pdfPage = pdfDoc.addPage(copied);
    } else {
      pdfPage = pdfDoc.addPage([p.widthPt, p.heightPt]);
    }

    const { width: pageW, height: pageH } = pdfPage.getSize();
    const rawPageEls = elements.filter((el) => el.pageId === p.id);
    // Preserve untouched original PDF spans verbatim unless the user actually modified them
    const pageEls = rawPageEls.filter((el) => {
      if (el.type !== 'text' || !el.sourceSpanId) return true;
      const orig = p.extractedSpans.find((s) => s.id === el.sourceSpanId);
      if (!orig) return true;
      const unchanged =
        el.text === orig.text &&
        Math.abs(el.xPt - orig.xPt) < 0.25 &&
        Math.abs(el.yPt - orig.yPt) < 0.25 &&
        el.fontFamilyLabel === orig.fontFamilyLabel &&
        Math.abs(el.fontSizePt - orig.fontSizePt) < 0.05 &&
        el.bold === orig.bold &&
        el.italic === orig.italic &&
        el.color.toUpperCase() === orig.color.toUpperCase() &&
        !el.linkUrl;
      return !unchanged;
    });

    // 1. Tight whiteout/bg patches for edited original PDF text (never bleed onto table borders)
    for (const el of pageEls) {
      if (el.type === 'text' && el.replacesRect) {
        const rr = el.replacesRect;
        const baseY = el.baselineYPt !== undefined ? el.baselineYPt : rr.yPt + el.fontSizePt * 0.82;
        const descender = Math.max(1.0, el.fontSizePt * 0.16);
        const patchTop = baseY - el.fontSizePt * 0.76;
        const patchBottom = baseY + descender;
        const bgRgb = (el.replacesBgColor && hexToRgbValues(el.replacesBgColor)) || { r: 1, g: 1, b: 1 };
        pdfPage.drawRectangle({
          x: rr.xPt - 0.5,
          y: pageH - patchBottom,
          width: rr.widthPt + 2,
          height: patchBottom - patchTop,
          color: rgb(bgRgb.r, bgRgb.g, bgRgb.b),
        });
      }
    }

    // 2. Whiteouts and Shapes
    for (const el of pageEls) {
      if (el.type !== 'whiteout' && el.type !== 'shape') continue;
      const fillRgb = hexToRgbValues(el.backgroundColor);
      const borderRgb = hexToRgbValues(el.borderColor);
      const pdfY = pageH - el.yPt - el.heightPt;

      if (el.shapeKind === 'whiteout' || el.shapeKind === 'rectangle') {
        pdfPage.drawRectangle({
          x: el.xPt,
          y: pdfY,
          width: Math.max(1, el.widthPt),
          height: Math.max(1, el.heightPt),
          color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
          borderColor: borderRgb && el.borderWidth > 0 ? rgb(borderRgb.r, borderRgb.g, borderRgb.b) : undefined,
          borderWidth: el.borderWidth,
        });
      } else if (el.shapeKind === 'ellipse') {
        pdfPage.drawEllipse({
          x: el.xPt + el.widthPt / 2,
          y: pdfY + el.heightPt / 2,
          xScale: Math.max(1, el.widthPt / 2),
          yScale: Math.max(1, el.heightPt / 2),
          color: fillRgb ? rgb(fillRgb.r, fillRgb.g, fillRgb.b) : undefined,
          borderColor: borderRgb && el.borderWidth > 0 ? rgb(borderRgb.r, borderRgb.g, borderRgb.b) : undefined,
          borderWidth: el.borderWidth,
        });
      } else if (el.shapeKind === 'line' || el.shapeKind === 'arrow') {
        const lineRgb = borderRgb || { r: 1, g: 0, b: 0 };
        const x1 = el.xPt;
        const y1 = pageH - el.yPt;
        const x2 = el.xPt + el.widthPt;
        const y2 = pageH - (el.yPt + el.heightPt);
        pdfPage.drawLine({
          start: { x: x1, y: y1 },
          end: { x: x2, y: y2 },
          thickness: Math.max(1, el.borderWidth),
          color: rgb(lineRgb.r, lineRgb.g, lineRgb.b),
        });
        if (el.shapeKind === 'arrow') {
          const angle = Math.atan2(y2 - y1, x2 - x1);
          const headLen = Math.max(8, el.borderWidth * 4);
          const ax1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
          const ay1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
          const ax2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
          const ay2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
          pdfPage.drawLine({
            start: { x: x2, y: y2 },
            end: { x: ax1, y: ay1 },
            thickness: Math.max(1, el.borderWidth),
            color: rgb(lineRgb.r, lineRgb.g, lineRgb.b),
          });
          pdfPage.drawLine({
            start: { x: x2, y: y2 },
            end: { x: ax2, y: ay2 },
            thickness: Math.max(1, el.borderWidth),
            color: rgb(lineRgb.r, lineRgb.g, lineRgb.b),
          });
        }
      }
    }

    // 3. Annotations
    for (const el of pageEls) {
      if (el.type !== 'annotation') continue;
      const c = hexToRgbValues(el.color) || { r: 1, g: 0.84, b: 0 };
      if (el.kind === 'highlight') {
        pdfPage.drawRectangle({
          x: el.xPt,
          y: pageH - el.yPt - el.heightPt,
          width: el.widthPt,
          height: el.heightPt,
          color: rgb(c.r, c.g, c.b),
          opacity: 0.35,
        });
      } else if (el.kind === 'underline') {
        const uy = pageH - el.yPt - el.heightPt;
        pdfPage.drawLine({
          start: { x: el.xPt, y: uy },
          end: { x: el.xPt + el.widthPt, y: uy },
          thickness: 1.8,
          color: rgb(c.r, c.g, c.b),
        });
      } else if (el.kind === 'strikeout') {
        const sy = pageH - el.yPt - el.heightPt / 2;
        pdfPage.drawLine({
          start: { x: el.xPt, y: sy },
          end: { x: el.xPt + el.widthPt, y: sy },
          thickness: 1.8,
          color: rgb(c.r, c.g, c.b),
        });
      } else if ((el.kind === 'draw' || el.kind === 'freehand_highlight') && el.points && el.points.length > 1) {
        const isHl = el.kind === 'freehand_highlight';
        for (let k = 1; k < el.points.length; k++) {
          const p0 = el.points[k - 1];
          const p1 = el.points[k];
          pdfPage.drawLine({
            start: { x: p0.xPt, y: pageH - p0.yPt },
            end: { x: p1.xPt, y: pageH - p1.yPt },
            thickness: isHl ? 10 : 2,
            color: rgb(c.r, c.g, c.b),
            opacity: isHl ? 0.35 : 1,
          });
        }
      } else if (el.kind === 'comment') {
        pdfPage.drawRectangle({
          x: el.xPt,
          y: pageH - el.yPt - 18,
          width: 18,
          height: 18,
          color: rgb(1, 0.85, 0.25),
          borderColor: rgb(0.75, 0.55, 0.05),
          borderWidth: 1,
        });
      }
    }

    // 4. Images / Stamps / Signatures
    for (const el of pageEls) {
      if (el.type !== 'image') continue;
      try {
        let embedded;
        if (el.dataUrl.startsWith('data:image/svg+xml')) {
          const pngBytes = await svgDataUrlToPngBytes(el.dataUrl, 480, 160);
          embedded = await pdfDoc.embedPng(pngBytes);
        } else {
          const { bytes, isPng } = dataUrlToUint8Array(el.dataUrl);
          embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
        }
        pdfPage.drawImage(embedded, {
          x: el.xPt,
          y: pageH - el.yPt - el.heightPt,
          width: el.widthPt,
          height: el.heightPt,
        });
      } catch {
        // skip invalid image
      }
    }

    // 5. Text Elements
    for (const el of pageEls) {
      if (el.type !== 'text' || !el.text.trim()) continue;
      const std = isStandardPdfFont(el.fontFamilyLabel);
      const isAsciiOnly = /^[\x20-\x7E\n\r\t]*$/.test(el.text);

      if (std && isAsciiOnly) {
        let font = fonts.helvetica;
        if (std === 'helvetica') {
          font = el.bold && el.italic ? fonts.helveticaBoldOblique : el.bold ? fonts.helveticaBold : el.italic ? fonts.helveticaOblique : fonts.helvetica;
        } else if (std === 'times') {
          font = el.bold && el.italic ? fonts.timesBoldItalic : el.bold ? fonts.timesBold : el.italic ? fonts.timesItalic : fonts.times;
        } else {
          font = el.bold && el.italic ? fonts.courierBoldOblique : el.bold ? fonts.courierBold : el.italic ? fonts.courierOblique : fonts.courier;
        }
        const c = hexToRgbValues(el.color) || { r: 0, g: 0, b: 0 };
        const lines = el.text.split('\n');
        const lineHeight = el.fontSizePt * 1.2;
        const exactBaselineTopDown =
          el.baselineYPt !== undefined && el.initialYPt !== undefined
            ? el.baselineYPt + (el.yPt - el.initialYPt)
            : el.yPt + el.fontSizePt * 0.84;
        lines.forEach((line, idx) => {
          let drawX = el.xPt;
          if (el.align === 'right') {
            const lw = font.widthOfTextAtSize(line, el.fontSizePt);
            drawX = Math.max(el.xPt, el.xPt + el.widthPt - lw);
          }
          pdfPage.drawText(line, {
            x: drawX,
            y: pageH - exactBaselineTopDown - idx * lineHeight,
            size: el.fontSizePt,
            font,
            color: rgb(c.r, c.g, c.b),
          });
        });
      } else {
        // Render custom Google font or Unicode text to crisp 3x PNG aligned to exact PDF baseline
        const rendered = renderTextToPngBytes(el);
        const embedded = await pdfDoc.embedPng(rendered.bytes);
        const exactBaselineTopDown =
          el.baselineYPt !== undefined && el.initialYPt !== undefined
            ? el.baselineYPt + (el.yPt - el.initialYPt)
            : el.yPt + el.fontSizePt * 0.84;
        const topTopDown = exactBaselineTopDown - rendered.baselineFromTopPt;
        pdfPage.drawImage(embedded, {
          x: el.xPt,
          y: pageH - topTopDown - rendered.heightPt,
          width: rendered.widthPt,
          height: rendered.heightPt,
        });
      }
    }

    // 6. Form Elements & Symbols
    for (const el of pageEls) {
      if (el.type !== 'form') continue;
      const pdfY = pageH - el.yPt - el.heightPt;
      if (el.fieldKind === 'xmark') {
        pdfPage.drawText('X', { x: el.xPt + 2, y: pdfY + 3, size: 15, font: fonts.helveticaBold, color: rgb(0, 0, 0) });
      } else if (el.fieldKind === 'checkmark') {
        pdfPage.drawLine({ start: { x: el.xPt + 2, y: pdfY + 7 }, end: { x: el.xPt + 6, y: pdfY + 2 }, thickness: 2, color: rgb(0, 0, 0) });
        pdfPage.drawLine({ start: { x: el.xPt + 6, y: pdfY + 2 }, end: { x: el.xPt + 14, y: pdfY + 13 }, thickness: 2, color: rgb(0, 0, 0) });
      } else if (el.fieldKind === 'blackdot') {
        pdfPage.drawEllipse({ x: el.xPt + 7, y: pdfY + 7, xScale: 5, yScale: 5, color: rgb(0, 0, 0) });
      } else if (el.fieldKind === 'text' || el.fieldKind === 'textarea') {
        const tf = form.createTextField(el.name || `field_${el.id}`);
        if (el.fieldKind === 'textarea') tf.enableMultiline();
        tf.setText(el.value || '');
        tf.addToPage(pdfPage, { x: el.xPt, y: pdfY, width: el.widthPt, height: el.heightPt });
      } else if (el.fieldKind === 'checkbox') {
        const cb = form.createCheckBox(el.name || `check_${el.id}`);
        if (el.checked) cb.check();
        cb.addToPage(pdfPage, { x: el.xPt, y: pdfY, width: el.widthPt, height: el.heightPt });
      } else if (el.fieldKind === 'dropdown') {
        const dd = form.createDropdown(el.name || `drop_${el.id}`);
        const opts = el.options && el.options.length > 0 ? el.options : ['Option 1', 'Option 2', 'Option 3'];
        dd.addOptions(opts);
        if (el.value) dd.select(el.value);
        dd.addToPage(pdfPage, { x: el.xPt, y: pdfY, width: el.widthPt, height: el.heightPt });
      } else if (el.fieldKind === 'radio') {
        const rg = form.createRadioGroup(el.name || `radio_${el.id}`);
        rg.addOptionToPage('yes', pdfPage, { x: el.xPt, y: pdfY, width: el.widthPt, height: el.heightPt });
        if (el.checked) rg.select('yes');
      } else if (el.fieldKind === 'signature') {
        pdfPage.drawRectangle({
          x: el.xPt,
          y: pdfY,
          width: el.widthPt,
          height: el.heightPt,
          borderColor: rgb(0.2, 0.5, 0.85),
          borderWidth: 1,
          color: rgb(0.95, 0.98, 1),
        });
        pdfPage.drawText('Sign here', {
          x: el.xPt + 6,
          y: pdfY + el.heightPt / 2 - 5,
          size: 10,
          font: fonts.helveticaOblique,
          color: rgb(0.35, 0.45, 0.6),
        });
      }
    }

    createdPages.push({ pdfPage, pageData: p, pageH, pageEls });
  }

  // 7. Links & Rotations (links need createdPages for internal page refs)
  for (const item of createdPages) {
    const { pdfPage, pageData, pageH, pageEls } = item;
    for (const el of pageEls) {
      if (el.type === 'link' || (el.type === 'text' && el.linkUrl)) {
        const rect = [
          el.xPt,
          pageH - el.yPt - el.heightPt,
          el.xPt + el.widthPt,
          pageH - el.yPt,
        ];
        if (el.type === 'link' && el.kind === 'page') {
          const targetIdx = Math.max(0, Math.min(createdPages.length - 1, (parseInt(el.targetValue, 10) || 1) - 1));
          const targetPageRef = createdPages[targetIdx].pdfPage.ref;
          const linkAnnot = pdfDoc.context.obj({
            Type: 'Annot',
            Subtype: 'Link',
            Rect: rect,
            Border: [0, 0, 0],
            Dest: [targetPageRef, PDFName.of('XYZ'), null, null, null],
          });
          const annots = pdfPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
          if (annots) annots.push(pdfDoc.context.register(linkAnnot));
          else pdfPage.node.set(PDFName.of('Annots'), pdfDoc.context.obj([pdfDoc.context.register(linkAnnot)]));
        } else {
          let uri = el.type === 'link' ? el.targetValue : el.linkUrl || '';
          if (el.type === 'link' && el.kind === 'email' && uri && !uri.startsWith('mailto:')) uri = `mailto:${uri}`;
          if (el.type === 'link' && el.kind === 'phone' && uri && !uri.startsWith('tel:')) uri = `tel:${uri}`;
          if (uri) {
            const linkAnnot = pdfDoc.context.obj({
              Type: 'Annot',
              Subtype: 'Link',
              Rect: rect,
              Border: [0, 0, 0],
              A: {
                Type: 'Action',
                S: 'URI',
                URI: PDFString.of(uri),
              },
            });
            const annots = pdfPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
            if (annots) annots.push(pdfDoc.context.register(linkAnnot));
            else pdfPage.node.set(PDFName.of('Annots'), pdfDoc.context.obj([pdfDoc.context.register(linkAnnot)]));
          }
        }
      }
    }

    if (pageData.rotation !== 0) {
      const existing = pdfPage.getRotation().angle;
      pdfPage.setRotation(degrees((existing + pageData.rotation) % 360));
    }
  }

  // 8. Attachments
  for (const att of attachments) {
    await pdfDoc.attach(att.bytes, att.name, {
      mimeType: att.mimeType || 'application/octet-stream',
    });
  }

  return pdfDoc.save();
}
