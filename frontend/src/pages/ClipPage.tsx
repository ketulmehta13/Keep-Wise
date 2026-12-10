import SharePage from './SharePage';

/** The small "Save to KeepWise" window opened by the bookmarklet and the browser extension. */
export default function ClipPage() {
  return (
    <main className="min-h-dvh bg-paper px-4 py-6 text-ink">
      <SharePage popup />
    </main>
  );
}
