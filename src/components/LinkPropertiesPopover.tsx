import React from 'react';
import { LinkKind, LinkOverlayElement } from '../types';
import { IconTrash } from './SejdaIcons';

interface LinkPropertiesPopoverProps {
  element: LinkOverlayElement;
  position: { left: number; top: number };
  onUpdate: (patch: Partial<LinkOverlayElement>) => void;
  onDelete: () => void;
  onClose: () => void;
}

export const LinkPropertiesPopover: React.FC<LinkPropertiesPopoverProps> = ({
  element,
  position,
  onUpdate,
  onDelete,
  onClose,
}) => {
  const rows: Array<{ kind: LinkKind; label: string; placeholder: string }> = [
    { kind: 'url', label: 'Link to external URL', placeholder: 'https://example.com' },
    { kind: 'email', label: 'Link to email address', placeholder: 'you@example.com' },
    { kind: 'phone', label: 'Link to phone number', placeholder: '+1234567890' },
    { kind: 'page', label: 'Link to internal page', placeholder: '2' },
  ];

  return (
    <div
      id="link-editable-menu"
      style={{
        position: 'absolute',
        left: position.left,
        top: position.top,
        width: 280,
        background: '#ffffff',
        border: '1px solid #d5d5d5',
        borderRadius: 6,
        boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
        padding: '14px 16px',
        zIndex: 690,
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <strong style={{ fontSize: 15, color: '#333333' }}>Link properties</strong>
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'none', border: 'none', fontSize: 19, color: '#aaaaaa', cursor: 'pointer', lineHeight: 1 }}
        >
          ×
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.map((r) => {
          const active = element.kind === r.kind;
          return (
            <label key={r.kind} style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13.5, color: '#333' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input
                  type="radio"
                  name={`link-kind-${element.id}`}
                  checked={active}
                  onChange={() => onUpdate({ kind: r.kind })}
                />
                <span>{r.label}</span>
              </span>
              <input
                type="text"
                placeholder={r.placeholder}
                value={active ? element.targetValue : ''}
                disabled={!active}
                onChange={(e) => onUpdate({ targetValue: e.target.value })}
                style={{
                  width: '100%',
                  padding: '6px 9px',
                  border: active ? '1px solid #66afe9' : '1px solid #e0e0e0',
                  borderRadius: 4,
                  background: active ? '#ffffff' : '#f7f7f7',
                  fontSize: 13.5,
                  outline: 'none',
                }}
              />
            </label>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 14,
          paddingTop: 10,
          borderTop: '1px solid #eeeeee',
          fontSize: 13,
        }}
      >
        <button
          type="button"
          onClick={onDelete}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            background: 'none',
            border: 'none',
            color: '#666666',
            cursor: 'pointer',
          }}
        >
          <IconTrash size={13} />
          <span>Delete link</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          style={{
            background: 'none',
            border: 'none',
            color: '#00bb88',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
};
