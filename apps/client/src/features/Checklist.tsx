import { useRef } from 'react';
import { Plus, X } from 'lucide-react';

export function Checklist({
  body,
  change,
  autoFocus,
}: {
  body: string;
  change(body: string): void;
  autoFocus: boolean;
}) {
  const fields = useRef(new Map<number, HTMLInputElement>());
  const items = (body || '- [ ] ').split('\n').map((line) => {
    const match = /^- \[([ xX])\] ?(.*)$/.exec(line);
    return { checked: Boolean(match && match[1] !== ' '), text: match ? match[2]! : line };
  });
  function commit(next: typeof items, focus?: number) {
    change(next.map((item) => `- [${item.checked ? 'x' : ' '}] ${item.text}`).join('\n'));
    if (focus !== undefined) requestAnimationFrame(() => fields.current.get(focus)?.focus());
  }
  function add(index: number) {
    const next = [...items];
    next.splice(index + 1, 0, { checked: false, text: '' });
    commit(next, index + 1);
  }
  function remove(index: number) {
    const next = items.filter((_, i) => i !== index);
    commit(next.length ? next : [{ checked: false, text: '' }], Math.max(0, index - 1));
  }
  return (
    <div className="checklist" aria-label="Elementy listy">
      {items.map((item, index) => (
        <div className={`checklist-row ${item.checked ? 'completed' : ''}`} key={index}>
          <input
            type="checkbox"
            checked={item.checked}
            aria-label={`Oznacz jako wykonane: ${item.text || `element ${index + 1}`}`}
            onChange={(event) =>
              commit(
                items.map((value, i) =>
                  i === index ? { ...value, checked: event.target.checked } : value,
                ),
              )
            }
          />
          <input
            ref={(element) => {
              if (element) fields.current.set(index, element);
              else fields.current.delete(index);
            }}
            autoFocus={autoFocus && index === 0}
            aria-label={`Element ${index + 1}`}
            placeholder="Dodaj element…"
            value={item.text}
            onChange={(event) =>
              commit(
                items.map((value, i) =>
                  i === index ? { ...value, text: event.target.value } : value,
                ),
              )
            }
            onPaste={(event) => {
              const text = event.clipboardData.getData('text');
              if (!text.includes('\n')) return;
              event.preventDefault();
              const field = event.currentTarget;
              const combined =
                item.text.slice(0, field.selectionStart ?? 0) +
                text +
                item.text.slice(field.selectionEnd ?? item.text.length);
              const pasted = combined
                .split(/\r?\n/)
                .filter(Boolean)
                .map((value) => ({ checked: false, text: value }));
              commit(
                [...items.slice(0, index), ...pasted, ...items.slice(index + 1)],
                index + Math.max(0, pasted.length - 1),
              );
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Enter') {
                event.preventDefault();
                add(index);
              }
              if (event.key === 'Backspace' && !item.text && items.length > 1) {
                event.preventDefault();
                remove(index);
              }
            }}
          />
          <button
            className="icon-button remove-item"
            aria-label={`Usuń element ${index + 1}`}
            onClick={() => remove(index)}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <button className="text-button add-item" onClick={() => add(items.length - 1)}>
        <Plus size={18} /> Dodaj element
      </button>
    </div>
  );
}
