"use client";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import {
  ApiError,
  deleteAiKey,
  saveAiKey,
  streamAiChat,
  type AiChatMessage,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { KeyRound, MessageSquare, Send, Sparkles, Square, Trash2, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const QUICK_PROMPTS = [
  "Who should I start this week?",
  "Any bench upgrades I should make?",
  "Check my FLEX spot",
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function AiChatDrawer() {
  const { user, refreshUser } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const focusedPlayerIds = (() => {
    const match = pathname?.match(/^\/players\/([^/]+)$/);
    return match && UUID_RE.test(match[1]) ? [match[1]] : [];
  })();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }

  async function handleSaveKey(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) return;
    setSavingKey(true);
    setKeyError(null);
    try {
      await saveAiKey(trimmed);
      await refreshUser();
      setApiKeyInput("");
      setShowKeyForm(false);
      setError(null);
    } catch (err) {
      setKeyError(err instanceof ApiError ? err.message : "Could not save API key");
    } finally {
      setSavingKey(false);
    }
  }

  async function handleRemoveKey() {
    setSavingKey(true);
    setKeyError(null);
    try {
      await deleteAiKey();
      await refreshUser();
      setShowKeyForm(false);
    } catch (err) {
      setKeyError(err instanceof ApiError ? err.message : "Could not remove API key");
    } finally {
      setSavingKey(false);
    }
  }

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming || !user) return;

    setError(null);
    const nextMessages: AiChatMessage[] = [
      ...messages,
      { role: "user", content: trimmed },
    ];
    setMessages([...nextMessages, { role: "assistant", content: "" }]);
    setInput("");
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamAiChat(nextMessages, {
        playerIds: focusedPlayerIds,
        signal: controller.signal,
        onDelta: (delta) => {
          setMessages((prev) => {
            if (prev.length === 0) return prev;
            const copy = [...prev];
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, content: last.content + delta };
            return copy;
          });
        },
      });
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError(e instanceof ApiError ? e.message : "Failed to reach AI advisor");
        setMessages(nextMessages);
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  }

  const needsKey = !!user && !user.has_ai_key;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-ink px-4 py-3 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-[1.03] hover:bg-accent active:scale-[0.98]"
        aria-label="Open Start/Sit AI Assistant"
      >
        <Sparkles className="h-4 w-4 text-accent-light" />
        <span>Start/Sit AI</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-ink/35 backdrop-blur-[1px]"
          onClick={() => setOpen(false)}
        >
          <aside
            role="dialog"
            aria-label="Start/Sit AI Assistant"
            className="flex h-full w-full max-w-md flex-col border-l border-line bg-paper shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-accent" />
                <div>
                  <h2 className="font-display text-base font-semibold uppercase tracking-wide text-ink">
                    Start / Sit Advisor
                  </h2>
                  <p className="text-xs text-muted">
                    Grounded in your roster, matchups &amp; recent form
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {user && (
                  <button
                    type="button"
                    onClick={() => setShowKeyForm((v) => !v)}
                    className={cn(
                      "rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink",
                      showKeyForm && "bg-paper text-ink",
                    )}
                    aria-label="Gemini API key settings"
                    title="Gemini API key"
                  >
                    <KeyRound className="h-4 w-4" />
                  </button>
                )}
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      stop();
                      setMessages([]);
                      setError(null);
                    }}
                    className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
                    aria-label="Clear chat"
                    title="Clear chat"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {!user ? (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <p className="text-sm text-ink">
                  Sign in to get start/sit recommendations tailored to your synced league.
                </p>
                <Link href="/login?next=/my-team" onClick={() => setOpen(false)} className="mt-4">
                  <Button size="sm">Sign in</Button>
                </Link>
              </div>
            ) : needsKey || showKeyForm ? (
              <div className="flex flex-1 flex-col justify-center p-6">
                <h3 className="font-display text-sm font-semibold uppercase tracking-wide text-ink">
                  {user.has_ai_key ? "Update your Gemini API key" : "Add your Gemini API key"}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Each account uses its own free Google Gemini key, encrypted at rest. Create one at{" "}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent underline"
                  >
                    aistudio.google.com
                  </a>
                  .
                </p>
                <form onSubmit={handleSaveKey} className="mt-4 space-y-3">
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="AIza..."
                    autoComplete="off"
                    className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                  />
                  {keyError && (
                    <p className="text-xs text-red-700">{keyError}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" size="sm" disabled={savingKey || !apiKeyInput.trim()}>
                      {savingKey ? "Saving…" : "Save key"}
                    </Button>
                    {user.has_ai_key && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={savingKey}
                          onClick={() => setShowKeyForm(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={savingKey}
                          onClick={handleRemoveKey}
                          className="ml-auto text-red-700 hover:text-red-800"
                        >
                          Remove key
                        </Button>
                      </>
                    )}
                  </div>
                </form>
              </div>
            ) : (
              <>
                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {messages.length === 0 ? (
                    <div className="space-y-4 pt-4">
                      <p className="text-sm text-muted">
                        Ask who to start this week. I&apos;ll check your starters, bench, injuries,
                        bye weeks, and opponent defense ranks.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {QUICK_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => send(prompt)}
                            className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent/40 hover:bg-accent/5"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={cn(
                          "rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
                          m.role === "user"
                            ? "ml-8 bg-ink text-white"
                            : "mr-4 border border-line bg-surface text-ink",
                        )}
                      >
                        {m.content || (streaming && idx === messages.length - 1 ? "Thinking…" : "")}
                      </div>
                    ))
                  )}
                  {error && (
                    <p className="rounded-lg border border-red-600/30 bg-red-50 px-3 py-2 text-xs text-red-800">
                      {error}
                    </p>
                  )}
                  <div ref={bottomRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(input);
                  }}
                  className="border-t border-line bg-surface p-3"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="Ask about your lineup…"
                      disabled={streaming}
                      className="h-10 flex-1 rounded-lg border border-line bg-paper px-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                    />
                    {streaming ? (
                      <Button type="button" size="sm" variant="outline" onClick={stop}>
                        <Square className="h-3.5 w-3.5" />
                      </Button>
                    ) : (
                      <Button type="submit" size="sm" disabled={!input.trim()}>
                        <Send className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </form>
              </>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
