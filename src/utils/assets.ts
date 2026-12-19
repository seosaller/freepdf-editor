import { SavedAsset } from '../types';

const loadedFonts = new Set<string>();

export function loadGoogleFont(familyName: string): void {
  if (!familyName) return;
  const clean = familyName.trim();
  if (loadedFonts.has(clean)) return;
  loadedFonts.add(clean);

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  const encoded = encodeURIComponent(clean).replace(/%20/g, '+');
  link.href = `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
  document.head.appendChild(link);
}

export function createDefaultDraftStamp(): SavedAsset {
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 84;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#E52323';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  ctx.fillStyle = '#E52323';
  ctx.font = '700 44px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DRAFT', canvas.width / 2, canvas.height / 2 + 2);
  return {
    id: 'stamp-draft-default',
    label: 'DRAFT',
    dataUrl: canvas.toDataURL('image/png'),
    width: 112,
    height: 40,
  };
}

export function createCustomStampDataUrl(
  subject: string,
  author: string,
  dateLabel: string,
  color: string
): { dataUrl: string; width: number; height: number } {
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 170;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const r = 24;
  const x = 6;
  const y = 6;
  const w = canvas.width - 12;
  const h = canvas.height - 12;
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '700 52px "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(subject || 'Approved', 30, 26);

  const sub = [author ? `By ${author}` : '', dateLabel ? `at ${dateLabel}` : '']
    .filter(Boolean)
    .join(' ');
  if (sub) {
    ctx.font = '400 24px "Helvetica Neue", Helvetica, Arial, sans-serif';
    ctx.fillText(sub, 30, 106);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: 185,
    height: 56,
  };
}

export function createDefaultSampleSignature(): SavedAsset {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="100" viewBox="0 0 320 100">
    <path d="M45 25 C58 18, 66 55, 58 76 C52 88, 30 85, 22 72" fill="none" stroke="#222" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="72" cy="70" r="2" fill="#222"/>
    <path d="M88 74 L106 24 L118 74 M92 58 L114 58" fill="none" stroke="#222" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M124 52 C124 85, 124 88, 124 88 M124 54 C136 46, 140 68, 124 70" fill="none" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M144 52 C144 85, 144 88, 144 88 M144 54 C156 46, 160 68, 144 70" fill="none" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M166 26 L166 72" fill="none" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M174 60 C186 58, 188 48, 178 48 C170 48, 170 70, 184 70" fill="none" stroke="#222" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M204 52 C194 48, 192 58, 200 61 C208 64, 206 72, 194 70" fill="none" stroke="#222" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M212 60 C224 58, 226 48, 216 48 C208 48, 208 70, 222 70" fill="none" stroke="#222" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M230 60 C242 58, 244 48, 234 48 C226 48, 226 70, 240 70" fill="none" stroke="#222" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M262 24 L262 72 M262 52 C248 48, 246 70, 262 70" fill="none" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
  return {
    id: 'sig-appleseed-default',
    label: 'J. Appleseed',
    dataUrl: `data:image/svg+xml;base64,${btoa(svg)}`,
    width: 150,
    height: 48,
  };
}

export async function createTypedSignatureDataUrl(
  name: string,
  fontCss: string,
  color: string
): Promise<{ dataUrl: string; width: number; height: number }> {
  try {
    await document.fonts.ready;
  } catch {
    // ignore
  }
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 180;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  ctx.font = `76px ${fontCss}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name || 'Signature', canvas.width / 2, canvas.height / 2);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: 180,
    height: 54,
  };
}

export function formatStampDate(style: string): string {
  const now = new Date();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[now.getMonth()];
  const day = now.getDate();
  const year = now.getFullYear();
  let hours = now.getHours();
  const mins = String(now.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;

  switch (style) {
    case 'none':
      return '';
    case 'date':
      return `${month} ${day}, ${year}`;
    case 'date-time':
      return `${hours}:${mins} ${ampm}, ${month} ${day}, ${year}`;
    case 'date-dm':
      return `${day} ${month} ${year}`;
    case 'date-time-dm':
      return `${hours}:${mins} ${ampm}, ${day} ${month} ${year}`;
    default:
      return `${hours}:${mins} ${ampm}, ${month} ${day}, ${year}`;
  }
}
