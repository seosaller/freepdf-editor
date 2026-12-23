export type ActiveToolId =
  | 'edit'
  | 'merge'
  | 'extract-pages'
  | 'delete-pages'
  | 'compress'
  | 'image-to-pdf'
  | 'pdf-to-word'
  | 'word-to-pdf'
  | 'signature-bg-remover'
  | 'blur-remover'
  | 'gif-bg-remover';

export type ToolMode =
  | 'text'
  | 'link'
  | 'form-symbol'
  | 'form-field'
  | 'image-place'
  | 'delete-image'
  | 'whiteout'
  | 'annotate-strikeout'
  | 'annotate-highlight'
  | 'annotate-underline'
  | 'annotate-freehand-highlight'
  | 'annotate-draw'
  | 'annotate-comment'
  | 'shape';

export type ShapeKind = 'ellipse' | 'rectangle' | 'line' | 'arrow';
export type FormFieldKind = 'text' | 'textarea' | 'dropdown' | 'radio' | 'checkbox' | 'signature';
export type FormSymbolKind = 'xmark' | 'checkmark' | 'blackdot';
export type LinkKind = 'url' | 'email' | 'phone' | 'page';
export type TextAlign = 'left' | 'right' | 'justify';

export interface ExtractedTextSpan {
  id: string;
  text: string;
  xPt: number;
  yPt: number; // top-down from top of page in PDF points (72 dpi)
  baselineYPt: number; // exact PDF baseline from top of page
  widthPt: number;
  heightPt: number;
  fontSizePt: number;
  fontName: string;
  fontFamilyLabel: string;
  fontCss: string;
  bold: boolean;
  italic: boolean;
  color: string;
  bgColor?: string;
  scaleX?: number;
  cssBaselineRatio?: number;
}

export interface PdfPageData {
  id: string;
  sourcePageIndex: number | null; // 0-based index in original PDF, null for blank inserted page
  widthPt: number;
  heightPt: number;
  rotation: 0 | 90 | 180 | 270;
  zoom: number;
  renderDataUrl: string | null;
  renderWidth: number;
  renderHeight: number;
  extractedSpans: ExtractedTextSpan[];
}

export interface TextOverlayElement {
  type: 'text';
  id: string;
  pageId: string;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
  text: string;
  fontFamilyLabel: string;
  fontCss: string;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
  color: string;
  linkUrl?: string;
  replacesRect?: {
    xPt: number;
    yPt: number;
    widthPt: number;
    heightPt: number;
  };
  replacesBgColor?: string;
  sourceSpanId?: string;
  scaleX?: number;
  cssBaselineRatio?: number;
  baselineYPt?: number;
  initialYPt?: number;
}

export interface LinkOverlayElement {
  type: 'link';
  id: string;
  pageId: string;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
  kind: LinkKind;
  targetValue: string;
}

export interface ShapeOrWhiteoutElement {
  type: 'shape' | 'whiteout';
  id: string;
  pageId: string;
  shapeKind: ShapeKind | 'whiteout';
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
  borderWidth: number;
  borderColor: string;
  backgroundColor: string;
}

export interface ImageOverlayElement {
  type: 'image';
  id: string;
  pageId: string;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
  dataUrl: string;
  label: string;
  kind: 'image' | 'stamp' | 'signature';
}

export interface FormOverlayElement {
  type: 'form';
  id: string;
  pageId: string;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
  fieldKind: FormFieldKind | FormSymbolKind;
  name: string;
  value: string;
  checked?: boolean;
  options?: string[];
  tabOrder: number;
}

export interface AnnotationOverlayElement {
  type: 'annotation';
  id: string;
  pageId: string;
  kind: 'strikeout' | 'highlight' | 'underline' | 'freehand_highlight' | 'draw' | 'comment';
  color: string;
  xPt: number;
  yPt: number;
  widthPt: number;
  heightPt: number;
  points?: Array<{ xPt: number; yPt: number }>;
  commentText?: string;
  createdAt?: string;
}

export type EditorElement =
  | TextOverlayElement
  | LinkOverlayElement
  | ShapeOrWhiteoutElement
  | ImageOverlayElement
  | FormOverlayElement
  | AnnotationOverlayElement;

export interface SavedAsset {
  id: string;
  label: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  bytes: Uint8Array;
}

export interface FontOption {
  label: string;
  alias?: string;
  css: string;
  googleFamily?: string;
  isDocumentFont?: boolean;
}
