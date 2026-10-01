import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import type { Note } from '@absolute/domain';
import { noteTitle } from '../polish';

export function NoteRow({
  note,
  tone,
  selecting,
  checked,
  open,
  select,
}: {
  note: Note;
  tone: number;
  selecting: boolean;
  checked: boolean;
  open(): void;
  select(): void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const pointerType = useRef('mouse');
  function cancel() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }
  useEffect(() => cancel, []);
  return (
    <button
      className={`note-row tone-${tone} ${checked ? 'selected' : ''}`}
      aria-pressed={selecting ? checked : undefined}
      onPointerDown={(event) => {
        held.current = false;
        pointerType.current = event.pointerType;
        if (selecting || event.button !== 0) return;
        origin.current = { x: event.clientX, y: event.clientY };
        cancel();
        timer.current = setTimeout(() => {
          held.current = true;
          select();
        }, 3000);
      }}
      onPointerMove={(event) => {
        if (Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > 10)
          cancel();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onContextMenu={(event) => {
        event.preventDefault();
        // Android can fire a context menu before the full three-second hold.
        if (pointerType.current === 'touch') return;
        if (!held.current) {
          cancel();
          held.current = true;
          select();
        }
      }}
      onClick={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        if (selecting) select();
        else open();
      }}
    >
      {selecting && (
        <span className={`selection-check ${checked ? 'checked' : ''}`} aria-hidden="true">
          {checked && <Check size={14} />}
        </span>
      )}
      <span className="note-row-title">{noteTitle(note)}</span>
    </button>
  );
}
