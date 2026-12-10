import { useMatch } from 'react-router';
import { Dialog } from '@/components/ui/Dialog';
import { useUiStore } from '@/stores/ui.store';
import { useCollection } from '@/features/collections/hooks';
import { canEdit } from '@/features/collections/types';
import { QuickAdd } from './QuickAdd';

/**
 * The "Save" main-nav action: the quick-add box in a dialog, available from any page.
 * On a collection page you can edit, the collection is pre-selected.
 */
export function SaveDialog() {
  const open = useUiStore((s) => s.saveOpen);
  const setOpen = useUiStore((s) => s.setSaveOpen);
  const match = useMatch('/app/collections/:collectionId');
  const collection = useCollection(open ? match?.params.collectionId : undefined);
  const defaultCollectionId = collection.data && canEdit(collection.data) ? collection.data.id : null;

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Save"
      description="Paste a link, jot a note, or add a screenshot or PDF."
      className="sm:max-w-xl"
    >
      <QuickAdd
        // Re-mount once the collection is known so the picker starts on it.
        key={defaultCollectionId ?? 'none'}
        defaultCollectionId={defaultCollectionId}
        onSaved={() => setOpen(false)}
        autoFocus
        minRows={3}
      />
    </Dialog>
  );
}
