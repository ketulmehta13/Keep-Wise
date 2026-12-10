import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from '@/components/layout/Logo';

const UPDATED = '2 December 2026';
// Operators set their own contact address at build time.
const CONTACT = import.meta.env.VITE_PRIVACY_CONTACT as string | undefined;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-20">
      <h2 id={id} className="mb-3 mt-10 text-2xl font-semibold">
        {title}
      </h2>
      <div className="flex flex-col gap-3 leading-relaxed text-ink-muted [&_strong]:text-ink">{children}</div>
    </section>
  );
}

/** Plain-language privacy policy describing exactly what this codebase does. */
export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <Link to="/" aria-label="KeepWise home">
            <Logo />
          </Link>
          <Link to="/app" className="text-sm font-medium text-accent hover:underline">
            Open KeepWise
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-20 pt-10">
        <h1 className="text-4xl font-semibold">Privacy Policy</h1>
        <p className="mt-2 text-sm text-ink-muted">Last updated {UPDATED}</p>

        <div className="mt-6 rounded-2xl border border-line bg-surface p-5">
          <p className="font-medium">The short version</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-muted">
            <li>Your library is yours. We don’t sell it, show ads, or use trackers.</li>
            <li>AI features send the text of your saves to Anthropic’s Claude. You can turn AI off at any time.</li>
            <li>Private notes are encrypted and never sent to AI.</li>
            <li>Administrators see only totals, never your saves, and every admin action is logged and visible to you.</li>
            <li>You can export everything, or delete your account and all of its data, from Settings.</li>
          </ul>
        </div>

        <nav aria-label="On this page" className="mt-6 text-sm">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-accent">
            {[
              ['collect', 'What we store'],
              ['ai', 'AI processing'],
              ['cookies', 'Cookies'],
              ['sharing', 'Sharing'],
              ['security', 'Security'],
              ['admin', 'Admin access'],
              ['controls', 'Your controls'],
              ['retention', 'Retention'],
              ['contact', 'Contact'],
            ].map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="hover:underline">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <Section id="collect" title="What we store">
          <p>
            <strong>Your account:</strong> name, email address, a bcrypt hash of your password (never the password itself), or your Google account ID if you
            sign in with Google, plus your settings.
          </p>
          <p>
            <strong>What you save:</strong> links and the readable text our server fetches from them, notes, uploaded images and PDFs (and text recognised in
            them), highlights, tags, collections and rules.
          </p>
          <p>
            <strong>Technical records:</strong> sign-in sessions (browser user agent, IP address, last used), an activity history of changes in your library
            (kept 180 days), and counts of AI usage (tokens and cost) for each feature.
          </p>
          <p>
            When you save a link, <strong>our server visits that page</strong> to read it, so the site sees a request from our server, not from you.
          </p>
        </Section>

        <Section id="ai" title="AI processing">
          <p>
            When AI is on, the text (and images) of your saves are sent to the AI provider this server uses — <strong>Google’s Gemini API</strong> or{' '}
            <strong>Anthropic’s Claude API</strong> (Settings → AI shows which) — to write summaries and suggest tags and categories. Anthropic’s commercial
            API terms state that inputs and outputs aren’t used to train their models; on Gemini’s free tier, Google may use them to improve its products.
          </p>
          <p>
            “Related items” and collection suggestions turn text into numeric vectors (embeddings). By default this runs <strong>on our own server</strong>; if an operator configures
            Voyage AI instead, text is sent to Voyage for this step.
          </p>
          <p>
            You can <strong>turn AI off</strong> in Settings → AI. From then on nothing of yours is sent to an AI provider (search becomes keyword-only), and
            you can also delete all existing summaries and embeddings. <strong>Private notes</strong> are never sent to AI, whatever this setting says.
          </p>
        </Section>

        <Section id="cookies" title="Cookies">
          <p>
            We use two <strong>httpOnly</strong> cookies to keep you signed in (a short-lived access token and a refresh token). That’s all: no analytics, no
            advertising, no third-party trackers. Your light/dark theme choice is stored in your browser’s local storage.
          </p>
        </Section>

        <Section id="sharing" title="Sharing">
          <p>
            Items in a collection you share are visible to its members with the role you choose (editor or viewer). If you publish a collection, anyone with
            its link can see the items in it. Your highlights stay personal even on shared items, and private notes can never be added to a collection.
          </p>
        </Section>

        <Section id="security" title="Security">
          <ul className="list-disc space-y-1 pl-5">
            <li>Passwords are hashed with bcrypt; sessions use rotating refresh tokens with reuse detection.</li>
            <li>Every request is checked against the signed-in account, so one account can’t read or change another’s data.</li>
            <li>
              Private notes are encrypted with <strong>AES-256-GCM</strong> before they reach the database.
            </li>
            <li>Traffic is encrypted with TLS; the database accepts connections only from our servers.</li>
          </ul>
        </Section>

        <Section id="admin" title="Administrator access">
          <p>
            Administrators can see <strong>aggregate statistics only</strong> (for example, how many items were saved this week). There is no admin screen for
            reading anyone’s saves. Every administrator request is recorded in an audit log, and any action that affects your account (for example, suspending
            it after abuse reports) appears in Settings → Privacy with the reason given.
          </p>
        </Section>

        <Section id="controls" title="Your controls">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Export</strong> everything (JSON, CSV, browser bookmarks, Markdown highlights) from Settings → Export, including your private notes.
            </li>
            <li>
              <strong>Turn AI off</strong> and delete AI-generated data from Settings → AI.
            </li>
            <li>
              <strong>Delete your account</strong> from Settings → Privacy. This permanently removes your items, notes, uploaded files, embeddings, highlights,
              collections you own, rules, tags and sessions. Items other people added to your shared collections stay with them.
            </li>
          </ul>
        </Section>

        <Section id="retention" title="Retention">
          <p>
            We keep your data while your account exists. Activity history is kept for 180 days and the security audit log for 13 months. When you delete your
            account, your data is removed immediately; AI usage counts are kept only as anonymous totals. Encrypted database backups held by our hosting
            provider may contain deleted data until they expire.
          </p>
          <p>KeepWise isn’t intended for children under 13.</p>
        </Section>

        <Section id="contact" title="Changes and contact">
          <p>If we change this policy we’ll update the date above and, for significant changes, tell you in the app.</p>
          <p>
            Questions or requests:{' '}
            {CONTACT ? (
              <a href={`mailto:${CONTACT}`} className="font-medium text-accent hover:underline">
                {CONTACT}
              </a>
            ) : (
              'contact the operator of this KeepWise instance.'
            )}
          </p>
        </Section>
      </main>
    </div>
  );
}
