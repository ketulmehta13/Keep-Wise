import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { motion } from 'framer-motion';
import { ArrowUp, MessageCircleQuestion, RotateCcw, Sparkles } from 'lucide-react';
import { PageTransition } from '@/components/layout/PageTransition';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { hostname } from '@/lib/format';
import { useAiStatus } from '@/features/search/hooks';
import type { Item } from '@/features/items/types';
import { askLibrary, type AnswerPart, type ChatTurn } from './api';

interface Message {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  parts?: AnswerPart[];
  sources?: Item[];
  error?: boolean;
}

const EXAMPLES = [
  'What have I saved about productivity?',
  'Summarise the articles I saved last week',
  'Which recipes use chickpeas?',
  'What did that React article say about memo?',
];

let nextId = 1;

/** Ask My Library: questions answered only from your saves, with citations back to each item. */
export default function AskPage() {
  const { data: ai } = useAiStatus();
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const disabled = ai ? !ai.llm.enabled : false;

  useEffect(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), [messages, pending]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [question]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (q.length < 2 || pending) return;
    const history: ChatTurn[] = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.text.slice(0, 4000) })).slice(-6);
    setMessages((prev) => [...prev, { id: nextId++, role: 'user', text: q }]);
    setQuestion('');
    setPending(true);
    try {
      const res = await askLibrary(q, history);
      setMessages((prev) => [
        ...prev,
        { id: nextId++, role: 'assistant', text: res.answer.map((p) => p.text).join(''), parts: res.answer, sources: res.sources },
      ]);
    } catch (err) {
      setMessages((prev) => [...prev, { id: nextId++, role: 'assistant', text: (err as Error).message, error: true }]);
    } finally {
      setPending(false);
      inputRef.current?.focus();
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  // Opened directly while Claude isn't configured on the server: go back to the library.
  if (disabled) return <Navigate to="/app" replace />;

  return (
    <PageTransition>
      <div className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-3xl flex-col">
        <header className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold sm:text-4xl">Ask your library</h1>
            <p className="mt-1 text-sm text-ink-muted">Answers come only from what you’ve saved, with links back to each source.</p>
          </div>
          {messages.length > 0 && (
            <Button variant="ghost" size="sm" className="h-10 shrink-0" onClick={() => setMessages([])}>
              <RotateCcw className="size-4" aria-hidden="true" /> New chat
            </Button>
          )}
        </header>

        {disabled && (
          <p role="status" className="mb-6 rounded-xl border border-line bg-sunken p-4 text-sm text-ink-muted">
            Ask My Library needs Claude. Add <code className="font-mono text-ink">ANTHROPIC_API_KEY</code> to the server’s environment and restart it.
          </p>
        )}

        <div className="flex-1" aria-live="polite">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center py-10 text-center">
              <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
                <MessageCircleQuestion className="size-7" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-semibold">What do you want to remember?</h2>
              <ul className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                {EXAMPLES.map((ex) => (
                  <li key={ex}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void ask(ex)}
                      className="h-full min-h-12 w-full rounded-xl border border-line bg-surface px-4 py-3 text-left text-sm hover:border-accent/50 hover:bg-sunken disabled:opacity-50"
                    >
                      {ex}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ol className="flex flex-col gap-6">
              {messages.map((m) => (
                <motion.li key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                  {m.role === 'user' ? <UserBubble text={m.text} /> : <AnswerBlock message={m} />}
                </motion.li>
              ))}
              {pending && (
                <li className="flex items-center gap-2 text-sm text-ink-muted">
                  <Spinner className="size-4" /> Reading your library…
                </li>
              )}
            </ol>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={submit} className="sticky bottom-0 -mx-4 mt-6 bg-paper/90 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:mx-0 sm:px-0">
          <div className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30">
            <label htmlFor="ask-input" className="sr-only">
              Ask a question about your library
            </label>
            <textarea
              id="ask-input"
              ref={inputRef}
              rows={1}
              value={question}
              maxLength={1000}
              disabled={disabled}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(question);
                }
              }}
              placeholder="Ask anything about what you’ve saved…"
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-base outline-none placeholder:text-ink-faint sm:text-sm"
            />
            <Button type="submit" size="icon" aria-label="Ask" disabled={disabled || pending || question.trim().length < 2}>
              <ArrowUp className="size-5" aria-hidden="true" />
            </Button>
          </div>
        </form>
      </div>
    </PageTransition>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-on-accent">{text}</div>
  );
}

function AnswerBlock({ message }: { message: Message }) {
  if (message.error) {
    return <p className="rounded-xl border border-danger/40 bg-danger/5 p-4 text-sm text-danger">{message.text}</p>;
  }
  // Number each cited item once, in order of first citation.
  const order: string[] = [];
  for (const p of message.parts ?? []) for (const c of p.citations) if (!order.includes(c.itemId)) order.push(c.itemId);
  const cited = order.map((id) => message.sources?.find((s) => s.id === id)).filter((s): s is Item => Boolean(s));

  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent" aria-hidden="true">
        <Sparkles className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="whitespace-pre-wrap leading-relaxed">
          {message.parts?.map((p, i) => (
            <span key={i}>
              {p.text}
              {[...new Set(p.citations.map((c) => c.itemId))].map((id) => {
                const n = order.indexOf(id) + 1;
                const quote = p.citations.find((c) => c.itemId === id)?.quote;
                return (
                  <Link
                    key={id}
                    to={`/app/items/${id}`}
                    title={quote ? `“${quote.trim()}”` : undefined}
                    aria-label={`Source ${n}`}
                    className="mx-0.5 inline-grid h-5 min-w-5 place-items-center rounded-md bg-accent-soft px-1 align-text-top font-sans text-[11px] font-semibold text-accent hover:bg-accent hover:text-on-accent"
                  >
                    {n}
                  </Link>
                );
              })}
            </span>
          ))}
        </div>
        {cited.length > 0 && (
          <ol className="mt-4 flex flex-col gap-1.5 border-t border-line pt-3">
            {cited.map((s, i) => (
              <li key={s.id}>
                <Link to={`/app/items/${s.id}`} className="group flex min-h-9 items-center gap-2 text-sm">
                  <span className="grid size-5 shrink-0 place-items-center rounded-md bg-sunken text-[11px] font-semibold text-ink-muted">{i + 1}</span>
                  <span className={cn('min-w-0 truncate font-medium group-hover:text-accent')}>{s.title || 'Untitled'}</span>
                  {s.url && <span className="hidden shrink-0 text-xs text-ink-faint sm:inline">{hostname(s.url)}</span>}
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
