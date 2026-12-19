import React, { useState, useRef, useEffect } from 'react';
import {
  MORE_WEB_FONTS,
  SIGNATURE_COLORS,
  SIGNATURE_FONTS,
  STAMP_COLORS,
} from '../constants/fontsAndColors';
import { AttachmentItem, SavedAsset } from '../types';
import {
  createCustomStampDataUrl,
  createTypedSignatureDataUrl,
  formatStampDate,
  loadGoogleFont,
} from '../utils/assets';
import { IconSearch, IconTrash } from './SejdaIcons';

/* ==================== CREATE SIGNATURE MODAL ==================== */
interface CreateSignatureModalProps {
  onClose: () => void;
  onSave: (asset: SavedAsset, saveToLibrary: boolean) => void;
}

export const CreateSignatureModal: React.FC<CreateSignatureModalProps> = ({ onClose, onSave }) => {
  const [tab, setTab] = useState<'type' | 'draw' | 'upload' | 'camera'>('type');
  const [saveChecked, setSaveChecked] = useState(true);
  const [name, setName] = useState('Alex Appleseed');
  const [color, setColor] = useState('#000000');
  const [selectedFontIdx, setSelectedFontIdx] = useState(0);

  // Draw canvas
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);

  // Camera
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (tab !== 'camera') {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      return;
    }
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: true })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setCameraError(null);
      })
      .catch(() => {
        setCameraError("Click 'Allow' in the pop-up above to activate your camera, or use Type / Draw / Upload.");
      });
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [tab]);

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo((e.clientX - rect.left) * (canvas.width / rect.width), (e.clientY - rect.top) * (canvas.height / rect.height));
    setIsDrawing(true);
    setHasDrawn(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d')!;
    ctx.lineTo((e.clientX - rect.left) * (canvas.width / rect.width), (e.clientY - rect.top) * (canvas.height / rect.height));
    ctx.stroke();
  };

  const clearDraw = () => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleSave = async () => {
    if (tab === 'type') {
      const font = SIGNATURE_FONTS[selectedFontIdx] || SIGNATURE_FONTS[0];
      const res = await createTypedSignatureDataUrl(name, font.css, color);
      onSave(
        {
          id: `sig-${Date.now()}`,
          label: name || 'Signature',
          dataUrl: res.dataUrl,
          width: res.width,
          height: res.height,
        },
        saveChecked
      );
      onClose();
    } else if (tab === 'draw') {
      const canvas = drawCanvasRef.current;
      if (!canvas || !hasDrawn) return;
      onSave(
        {
          id: `sig-${Date.now()}`,
          label: 'Drawn signature',
          dataUrl: canvas.toDataURL('image/png'),
          width: 170,
          height: 58,
        },
        saveChecked
      );
      onClose();
    }
  };

  const handleUploadImage = (files: FileList | null) => {
    if (!files || !files[0]) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const ratio = img.width / Math.max(1, img.height);
        onSave(
          {
            id: `sig-${Date.now()}`,
            label: files[0].name,
            dataUrl,
            width: Math.min(200, Math.max(90, 60 * ratio)),
            height: 60,
          },
          saveChecked
        );
        onClose();
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(files[0]);
  };

  const handleCaptureCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext('2d')!.drawImage(video, 0, 0);
    onSave(
      {
        id: `sig-${Date.now()}`,
        label: 'Camera signature',
        dataUrl: c.toDataURL('image/png'),
        width: 170,
        height: 75,
      },
      saveChecked
    );
    onClose();
  };

  return (
    <div className="sejda-modal-backdrop" onMouseDown={onClose}>
      <div className="sejda-modal" style={{ maxWidth: 660 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sejda-modal-header">
          <h4 className="sejda-modal-title">Create signature</h4>
          <button type="button" className="sejda-modal-close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="sejda-modal-body">
          <div className="sig-tabs-row">
            <div className="sig-tabs">
              <button type="button" className={`sig-tab ${tab === 'type' ? 'active' : ''}`} onClick={() => setTab('type')}>
                <span>⌨</span> Type
              </button>
              <button type="button" className={`sig-tab ${tab === 'draw' ? 'active' : ''}`} onClick={() => setTab('draw')}>
                <span>✍</span> Draw
              </button>
              <button type="button" className={`sig-tab ${tab === 'upload' ? 'active' : ''}`} onClick={() => setTab('upload')}>
                <span>🖼</span> Upload Image
              </button>
              <button type="button" className={`sig-tab ${tab === 'camera' ? 'active' : ''}`} onClick={() => setTab('camera')}>
                <span>📷</span> Camera
              </button>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#333', cursor: 'pointer' }}>
              <input type="checkbox" checked={saveChecked} onChange={(e) => setSaveChecked(e.target.checked)} />
              <span>Save signature</span>
            </label>
          </div>

          {tab === 'type' && (
            <div>
              <div style={{ textAlign: 'center' }}>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Type your name"
                  style={{
                    width: 280,
                    padding: '7px 12px',
                    border: '1px solid #66afe9',
                    borderRadius: 4,
                    boxShadow: '0 0 6px rgba(102,175,233,0.4)',
                    fontSize: 15,
                    outline: 'none',
                  }}
                />
              </div>

              <div className="sig-color-dots">
                {SIGNATURE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`sig-color-dot ${color === c ? 'active' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>

              <div className="sig-preview-grid">
                {SIGNATURE_FONTS.map((sf, idx) => (
                  <div
                    key={sf.name}
                    className={`sig-preview-card ${selectedFontIdx === idx ? 'active' : ''}`}
                    style={{ fontFamily: sf.css, color }}
                    onClick={() => setSelectedFontIdx(idx)}
                  >
                    {name || 'Alex Appleseed'}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'draw' && (
            <div style={{ textAlign: 'center' }}>
              <div className="sig-color-dots">
                {SIGNATURE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`sig-color-dot ${color === c ? 'active' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
              <div style={{ color: '#888', marginBottom: 10, fontSize: 14 }}>
                Sign your name using your mouse or touchpad.
              </div>
              <div style={{ position: 'relative', display: 'inline-block', width: '100%' }}>
                <canvas
                  ref={drawCanvasRef}
                  width={560}
                  height={190}
                  style={{
                    width: '100%',
                    height: 190,
                    border: '1px solid #e0e0e0',
                    borderRadius: 4,
                    cursor: 'crosshair',
                    background: '#ffffff',
                    touchAction: 'none',
                  }}
                  onPointerDown={startDraw}
                  onPointerMove={moveDraw}
                  onPointerUp={() => setIsDrawing(false)}
                  onPointerLeave={() => setIsDrawing(false)}
                />
                <button
                  type="button"
                  onClick={clearDraw}
                  title="Clear signature"
                  style={{
                    position: 'absolute',
                    top: 10,
                    right: 10,
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    border: '1.5px solid #00bb88',
                    background: '#ffffff',
                    color: '#00bb88',
                    fontSize: 18,
                    lineHeight: 1,
                    cursor: 'pointer',
                  }}
                >
                  ×
                </button>
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div style={{ textAlign: 'center', padding: '28px 16px' }}>
              <p style={{ color: '#777', marginBottom: 16 }}>
                Upload an image file of your signature (PNG, JPG, GIF, WebP)
              </p>
              <label className="btn-sejda-green" style={{ display: 'inline-block', cursor: 'pointer' }}>
                Choose image file
                <input
                  type="file"
                  accept=".jpg,.jpeg,.gif,.tiff,.tif,.bmp,.png,.webp,image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleUploadImage(e.target.files)}
                />
              </label>
            </div>
          )}

          {tab === 'camera' && (
            <div style={{ textAlign: 'center', padding: '12px 16px' }}>
              <p style={{ color: '#666', fontSize: 13.5, marginBottom: 10 }}>
                Sign on a white piece of paper and hold it in front of the camera.
              </p>
              {cameraError ? (
                <div style={{ padding: 20, background: '#f8f8f8', borderRadius: 4, color: '#888' }}>{cameraError}</div>
              ) : (
                <div>
                  <video ref={videoRef} autoPlay playsInline style={{ width: '100%', maxHeight: 220, borderRadius: 4, background: '#000' }} />
                  <div style={{ marginTop: 10 }}>
                    <button type="button" className="btn-sejda-green" onClick={handleCaptureCamera}>
                      Take picture
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div style={{ textAlign: 'center', fontSize: 12, color: '#999', marginTop: 14 }}>
            This electronic signature is provided for convenience and is not guaranteed to be legally binding.
          </div>

          {(tab === 'type' || tab === 'draw') && (
            <div style={{ textAlign: 'center', marginTop: 14 }}>
              <button type="button" className="btn-sejda-green" style={{ minWidth: 96 }} onClick={handleSave}>
                Save
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== CREATE STAMP MODAL ==================== */
interface CreateStampModalProps {
  onClose: () => void;
  onSave: (asset: SavedAsset) => void;
}

export const CreateStampModal: React.FC<CreateStampModalProps> = ({ onClose, onSave }) => {
  const [subject, setSubject] = useState('Approved');
  const [author, setAuthor] = useState('Alex Appleseed');
  const [dateStyle, setDateStyle] = useState('date-time');
  const [color, setColor] = useState(STAMP_COLORS[0]);

  const formattedDate = formatStampDate(dateStyle);
  const subText = [author ? `By ${author}` : '', formattedDate ? `at ${formattedDate}` : '']
    .filter(Boolean)
    .join(' ');

  const handleSave = () => {
    const res = createCustomStampDataUrl(subject, author, formattedDate, color);
    onSave({
      id: `stamp-${Date.now()}`,
      label: subject || 'Approved',
      dataUrl: res.dataUrl,
      width: res.width,
      height: res.height,
    });
    onClose();
  };

  return (
    <div className="sejda-modal-backdrop" onMouseDown={onClose}>
      <div className="sejda-modal" style={{ maxWidth: 580 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sejda-modal-header">
          <h4 className="sejda-modal-title">Create stamp</h4>
          <button type="button" className="sejda-modal-close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="sejda-modal-body">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 24px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', border: '1px solid #d5d5d5', borderRadius: 4, fontSize: 14 }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Author</label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', border: '1px solid #d5d5d5', borderRadius: 4, fontSize: 14 }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Date and time</label>
              <select
                value={dateStyle}
                onChange={(e) => setDateStyle(e.target.value)}
                style={{ width: '100%', padding: '7px 10px', border: '1px solid #d5d5d5', borderRadius: 4, fontSize: 14, background: '#fff' }}
              >
                <option value="none">No date and time</option>
                <option value="date">{formatStampDate('date')}</option>
                <option value="date-time">{formatStampDate('date-time')}</option>
                <option value="date-dm">{formatStampDate('date-dm')}</option>
                <option value="date-time-dm">{formatStampDate('date-time-dm')}</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 600, fontSize: 13, marginBottom: 10 }}>Color</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {STAMP_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: c,
                      border: color === c ? '2px solid #fff' : 'none',
                      outline: color === c ? '2px solid #888' : 'none',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', margin: '26px 0 22px' }}>
            <div
              style={{
                border: `3px solid ${color}`,
                borderRadius: 12,
                padding: '8px 20px',
                color,
                minWidth: 260,
              }}
            >
              <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.15 }}>{subject || 'Approved'}</div>
              {subText && <div style={{ fontSize: 13, marginTop: 4 }}>{subText}</div>}
            </div>
          </div>

          <div style={{ textAlign: 'center' }}>
            <button type="button" className="btn-sejda-green" style={{ minWidth: 96 }} onClick={handleSave}>
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== MORE FONTS MODAL ==================== */
interface MoreFontsModalProps {
  selectedFontNames: string[];
  onClose: () => void;
  onConfirm: (fontNames: string[]) => void;
}

export const MoreFontsModal: React.FC<MoreFontsModalProps> = ({
  selectedFontNames,
  onClose,
  onConfirm,
}) => {
  const [search, setSearch] = useState('');
  const [checked, setChecked] = useState<Set<string>>(() => new Set(selectedFontNames));

  const filtered = MORE_WEB_FONTS.filter((f) =>
    f.toLowerCase().includes(search.trim().toLowerCase())
  );

  const toggle = (name: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else {
        next.add(name);
        loadGoogleFont(name);
      }
      return next;
    });
  };

  return (
    <div className="sejda-modal-backdrop" onMouseDown={onClose}>
      <div className="sejda-modal" style={{ maxWidth: 580 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sejda-modal-header">
          <h4 className="sejda-modal-title">More Fonts</h4>
          <button type="button" className="sejda-modal-close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="sejda-modal-body">
          <input
            type="text"
            placeholder="Type to search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            style={{
              width: '100%',
              padding: '9px 12px',
              border: '1px solid #d5d5d5',
              borderRadius: 4,
              fontSize: 15,
              marginBottom: 12,
              outline: 'none',
            }}
          />

          <div
            style={{
              maxHeight: 240,
              overflowY: 'auto',
              border: '1px solid #e0e0e0',
              borderRadius: 4,
            }}
          >
            {filtered.map((fname) => (
              <label
                key={fname}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '9px 14px',
                  borderBottom: '1px solid #f0f0f0',
                  cursor: 'pointer',
                  fontSize: 14.5,
                  color: '#222',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked.has(fname)}
                  onChange={() => toggle(fname)}
                />
                <span>{fname}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="sejda-modal-footer">
          <div style={{ fontSize: 12.5, color: '#777', maxWidth: 320 }}>
            Select any web font above to load it instantly in your browser.
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn-sejda-green"
              onClick={() => {
                const arr = Array.from(checked);
                arr.forEach(loadGoogleFont);
                onConfirm(arr);
                onClose();
              }}
            >
              Ok
            </button>
            <button type="button" className="btn-sejda-green-outline" onClick={onClose}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== FIND & REPLACE MODAL ==================== */
interface FindReplaceModalProps {
  onClose: () => void;
  onFindNext: (query: string, matchCase: boolean) => number;
  onReplaceOne: (query: string, replacement: string, matchCase: boolean, includeLinks: boolean) => boolean;
  onReplaceAll: (query: string, replacement: string, matchCase: boolean, includeLinks: boolean) => number;
}

export const FindReplaceModal: React.FC<FindReplaceModalProps> = ({
  onClose,
  onFindNext,
  onReplaceOne,
  onReplaceAll,
}) => {
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [includeLinks, setIncludeLinks] = useState(true);
  const [status, setStatus] = useState<string | null>(null);

  return (
    <div className="sejda-modal-backdrop" onMouseDown={onClose}>
      <div className="sejda-modal" style={{ maxWidth: 560 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sejda-modal-header">
          <h4 className="sejda-modal-title">Find &amp; Replace</h4>
          <button type="button" className="sejda-modal-close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="sejda-modal-body">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <input
              type="text"
              placeholder="Find"
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              autoFocus
              style={{ width: '100%', padding: '9px 12px', border: '1px solid #d5d5d5', borderRadius: 4, fontSize: 15 }}
            />
            <input
              type="text"
              placeholder="Replace"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              style={{ width: '100%', padding: '9px 12px', border: '1px solid #d5d5d5', borderRadius: 4, fontSize: 15 }}
            />
          </div>

          <div style={{ display: 'flex', gap: 22, marginTop: 14, fontSize: 14, color: '#333' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} />
              <span>Match case</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={includeLinks} onChange={(e) => setIncludeLinks(e.target.checked)} />
              <span>Include links</span>
            </label>
          </div>

          {status && <div style={{ marginTop: 10, fontSize: 13, color: '#0282e5' }}>{status}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
            <button
              type="button"
              className="btn-sejda-green-outline"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={() => {
                const count = onFindNext(findText, matchCase);
                setStatus(count > 0 ? `Found ${count} matching text item(s).` : 'No matches found.');
              }}
            >
              <IconSearch size={13} />
              <span>Find</span>
            </button>
            <button
              type="button"
              className="btn-sejda-green-outline"
              onClick={() => {
                const ok = onReplaceOne(findText, replaceText, matchCase, includeLinks);
                setStatus(ok ? 'Replaced 1 occurrence.' : 'No matching occurrence found.');
              }}
            >
              Replace
            </button>
            <button
              type="button"
              className="btn-sejda-green"
              onClick={() => {
                const n = onReplaceAll(findText, replaceText, matchCase, includeLinks);
                setStatus(`Replaced ${n} occurrence(s).`);
              }}
            >
              Replace all
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== ATTACHMENTS MODAL ==================== */
interface AttachmentsModalProps {
  attachments: AttachmentItem[];
  onAdd: (item: AttachmentItem) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

export const AttachmentsModal: React.FC<AttachmentsModalProps> = ({
  attachments,
  onAdd,
  onRemove,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      const buf = new Uint8Array(await f.arrayBuffer());
      onAdd({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        size: f.size,
        mimeType: f.type || 'application/octet-stream',
        bytes: buf,
      });
    }
  };

  return (
    <div className="sejda-modal-backdrop" onMouseDown={onClose}>
      <div className="sejda-modal" style={{ maxWidth: 580 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sejda-modal-header">
          <h4 className="sejda-modal-title">Attachments</h4>
          <button type="button" className="sejda-modal-close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="sejda-modal-body">
          <button
            type="button"
            className="btn-sejda-green-outline"
            onClick={() => inputRef.current?.click()}
          >
            + New Attachment
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {attachments.length === 0 ? (
            <div style={{ marginTop: 18, color: '#888', fontSize: 13.5 }}>No attachments added yet.</div>
          ) : (
            <div style={{ marginTop: 16, border: '1px solid #eee', borderRadius: 4 }}>
              {attachments.map((att) => (
                <div
                  key={att.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderBottom: '1px solid #f4f4f4',
                    fontSize: 13.5,
                  }}
                >
                  <span>
                    {att.name} <span style={{ color: '#999' }}>({Math.max(1, Math.round(att.size / 1024))} KB)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(att.id)}
                    style={{ background: 'none', border: 'none', color: '#999', cursor: 'pointer' }}
                  >
                    <IconTrash size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== PUBLISH FORM MODAL ==================== */
export const PublishFormModal: React.FC<{ onClose: () => void; onCopy: () => void }> = ({
  onClose,
  onCopy,
}) => (
  <div className="sejda-modal-backdrop" onMouseDown={onClose}>
    <div className="sejda-modal" style={{ maxWidth: 500 }} onMouseDown={(e) => e.stopPropagation()}>
      <div className="sejda-modal-header">
        <h4 className="sejda-modal-title">Publish for others to fill &amp; sign</h4>
        <button type="button" className="sejda-modal-close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="sejda-modal-body">
        <p style={{ color: '#555', marginTop: 0 }}>
          Share your interactive PDF form with recipients so they can fill out fields and add signatures.
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            readOnly
            value={window.location.href}
            style={{ flex: 1, padding: '8px 10px', border: '1px solid #d5d5d5', borderRadius: 4, background: '#fafafa' }}
          />
          <button
            type="button"
            className="btn-sejda-green"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              onCopy();
              onClose();
            }}
          >
            Copy link
          </button>
        </div>
      </div>
    </div>
  </div>
);

/* ==================== WEB URL UPLOAD MODAL ==================== */
export const WebUrlModal: React.FC<{
  onClose: () => void;
  onLoadUrl: (url: string) => void;
}> = ({ onClose, onLoadUrl }) => {
  const [url, setUrl] = useState('');
  return (
    <div className="sejda-modal-backdrop" onMouseDown={onClose}>
      <div className="sejda-modal" style={{ maxWidth: 520 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="sejda-modal-header">
          <h4 className="sejda-modal-title">Open PDF from Web Address (URL)</h4>
          <button type="button" className="sejda-modal-close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="sejda-modal-body">
          <input
            type="url"
            placeholder="https://example.com/document.pdf"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            autoFocus
            style={{ width: '100%', padding: '9px 12px', border: '1px solid #d5d5d5', borderRadius: 4, fontSize: 14 }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
            <button type="button" className="btn-sejda-green-outline" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-sejda-green"
              onClick={() => {
                if (url.trim()) {
                  onLoadUrl(url.trim());
                  onClose();
                }
              }}
            >
              Load PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
