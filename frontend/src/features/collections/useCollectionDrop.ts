import { useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { useBulkItems } from '@/features/items/hooks';
import { ITEMS_MIME, carriesItems, decodeDragIds, moveMessage } from '@/lib/dragItems';
import { canEdit, type Collection } from './types';

/** Makes an element a drop target that files dragged library cards into `collection`. */
export function useCollectionDrop(collection: Pick<Collection, 'id' | 'name' | 'role'>) {
  const bulk = useBulkItems();
  const [isOver, setIsOver] = useState(false);
  // dragenter/leave fire for every child; count them so the highlight doesn't flicker.
  const depth = useRef(0);
  const enabled = canEdit(collection);

  const accepts = (e: DragEvent) => enabled && carriesItems([...e.dataTransfer.types]);

  const dropProps = {
    onDragEnter: (e: DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      depth.current += 1;
      setIsOver(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    },
    onDragLeave: (e: DragEvent) => {
      if (!accepts(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setIsOver(false);
    },
    onDrop: (e: DragEvent) => {
      depth.current = 0;
      setIsOver(false);
      if (!accepts(e)) return;
      e.preventDefault();
      const ids = decodeDragIds(e.dataTransfer.getData(ITEMS_MIME));
      if (!ids.length) return;
      bulk.mutate(
        { action: 'move', ids, collectionId: collection.id },
        {
          onSuccess: (r) => (r.matched ? toast.success(moveMessage(ids.length, r.matched, collection.name)) : toast.error(moveMessage(ids.length, 0, collection.name))),
          onError: (err) => toast.error(err.message),
        },
      );
    },
  };

  return { isOver, dropProps: enabled ? dropProps : {} };
}
