import { Select } from '@/components/ui/Select';
import { useCollections } from './hooks';
import { canEdit } from './types';

interface CollectionSelectProps {
  value: string | null;
  onChange: (collectionId: string | null) => void;
  label?: string;
  hideLabel?: boolean;
  size?: 'sm' | 'md';
  noneLabel?: string;
  className?: string;
}

/** Lists collections the user can add items to. */
export function CollectionSelect({
  value,
  onChange,
  label = 'Collection',
  hideLabel,
  size,
  noneLabel = 'No collection',
  className,
}: CollectionSelectProps) {
  const { data: collections = [] } = useCollections();
  const writable = collections.filter(canEdit);
  // Keep a read-only current collection visible rather than silently showing "none".
  const current = value ? collections.find((c) => c.id === value) : undefined;
  const showCurrentReadOnly = current && !canEdit(current);

  return (
    <Select
      label={label}
      hideLabel={hideLabel}
      size={size}
      className={className}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">{noneLabel}</option>
      {showCurrentReadOnly && (
        <option value={current.id} disabled>
          {current.emoji ? `${current.emoji} ` : ''}
          {current.name} (view only)
        </option>
      )}
      {writable.map((c) => (
        <option key={c.id} value={c.id}>
          {c.emoji ? `${c.emoji} ` : ''}
          {c.name}
        </option>
      ))}
    </Select>
  );
}
