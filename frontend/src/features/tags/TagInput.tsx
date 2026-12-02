import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { TagChip } from '@/components/ui/TagChip';
import { cn } from '@/lib/cn';
import { useTags } from './hooks';
import { normalizeTag } from './api';

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  label?: string;
  hideLabel?: boolean;
  placeholder?: string;
  max?: number;
}

/**
 * Chips + autocomplete (ARIA combobox). Enter / comma adds, Backspace removes the
 * last chip, arrows move through suggestions from the user's existing tags.
 */
export function TagInput({ value, onChange, label = 'Tags', hideLabel, placeholder = 'Add a tag…', max = 20 }: TagInputProps) {
  const { data: allTags = [] } = useTags();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const listId = `${id}-list`;

  const query = normalizeTag(text);
  const suggestions = useMemo(
    () => allTags.filter((t) => !value.includes(t.name) && (!query || t.name.includes(query))).slice(0, 8),
    [allTags, value, query],
  );
  const showList = open && suggestions.length > 0;

  const add = (raw: string) => {
    const tag = normalizeTag(raw);
    setText('');
    setActive(-1);
    if (!tag || value.includes(tag) || value.length >= max) return;
    onChange([...value, tag]);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setOpen(true);
        setActive((a) => Math.min(a + 1, suggestions.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((a) => Math.max(a - 1, -1));
        break;
      case 'Enter':
      case ',':
        if (!text && active < 0) return;
        e.preventDefault();
        add(active >= 0 && suggestions[active] ? suggestions[active].name : text);
        break;
      case 'Backspace':
        if (!text && value.length) onChange(value.slice(0, -1));
        break;
      case 'Escape':
        if (showList) {
          e.stopPropagation();
          setOpen(false);
        }
        break;
    }
  };

  return (
    <div className="relative flex flex-col gap-1.5">
      <label htmlFor={id} className={cn('text-sm font-medium', hideLabel && 'sr-only')}>
        {label}
      </label>
      <div
        className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/40"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((tag) => (
          <TagChip key={tag} name={tag} onRemove={() => onChange(value.filter((t) => t !== tag))} />
        ))}
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          autoCapitalize="none"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            if (text) add(text);
          }}
          placeholder={value.length ? '' : placeholder}
          className="h-8 min-w-24 flex-1 bg-transparent px-1 text-base text-ink outline-none placeholder:text-ink-faint sm:text-sm"
        />
      </div>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Tag suggestions"
          className="absolute top-full z-30 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-line bg-surface p-1 shadow-lg"
        >
          {suggestions.map((t, i) => (
            <li
              key={t.name}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus in the input
                add(t.name);
              }}
              className={cn(
                'flex cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-sm',
                i === active ? 'bg-accent-soft text-accent' : 'hover:bg-sunken',
              )}
            >
              <span className="truncate">#{t.name}</span>
              <span className="text-xs text-ink-muted">{t.count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
