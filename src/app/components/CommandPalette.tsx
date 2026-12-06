/**
 * Command bar (⌘K / Ctrl+K). Live intent preview as you type: detected intent, confidence,
 * entities and modifiers. Low confidence → clarification chips (and the pick is learned).
 * Optional voice input via the Web Speech API (hidden when unsupported).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import { CLARIFY_THRESHOLD } from '../../morph-engine/index.ts';
import { paymentsDomain } from '../../domains/payments/config.ts';
import { clsx, pct } from '../lib/format.ts';
import { chooseClarification, engine, runCommand, store, useApp } from '../state.ts';
import { Icon } from './Icon.tsx';

const SUGGESTIONS = [
  "Investigate today's failed transactions",
  'Investigate HDFC UPI failures since 2pm',
  'Why did payments fail between 10am and 11am?',
  'Review suspicious payments above ₹10,000',
  "Reconcile yesterday's settlements",
  'Give me an executive summary for the CEO',
  'I have low vision',
  'Back to the overview',
];

const intentLabel = (id: string) => paymentsDomain.intents.find((i) => i.id === id)?.label ?? id;

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

function speechCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Mounts a fresh palette on every open, so text never leaks from the previous command. */
export function CommandPalette() {
  const open = useApp((s) => s.paletteOpen);
  const seed = useApp((s) => s.paletteSeed);
  const opens = useRef(0);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) opens.current += 1;
  wasOpen.current = open;
  return open ? <PaletteBody key={`${opens.current}|${seed}`} seed={seed} /> : null;
}

function PaletteBody({ seed }: { seed: string }) {
  const clarification = useApp((s) => s.clarification);
  const simNow = useApp((s) => s.simNow);
  const prefs = useApp((s) => s.prefs);
  const currentIntent = useApp((s) => s.current.intent);
  const [text, setText] = useState(seed);
  const [cursor, setCursor] = useState(-1);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const recog = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    requestAnimationFrame(() => input.current?.focus());
    return () => recog.current?.stop();
  }, []);

  const preview = useMemo(
    () =>
      text.trim().length > 1
        ? engine.resolve(text, { clock: { now: simNow, tzOffsetMin: 330 }, prefs, currentIntent })
        : null,
    [text, simNow, prefs, currentIntent],
  );
  const list = text.trim()
    ? SUGGESTIONS.filter((s) => s.toLowerCase().includes(text.toLowerCase().slice(0, 12)))
    : SUGGESTIONS;

  const close = () => store.set({ paletteOpen: false, clarification: null, paletteSeed: '' });
  const submit = async (value: string) => {
    if (!value.trim() || busy) return;
    setBusy(true);
    try {
      await runCommand(value);
    } finally {
      setBusy(false);
    }
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(list.length - 1, c + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(-1, c - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void submit(cursor >= 0 && list[cursor] ? list[cursor]! : text);
    }
  };
  const Speech = speechCtor();
  const toggleVoice = () => {
    if (!Speech) return;
    if (listening) {
      recog.current?.stop();
      return;
    }
    const r = new Speech();
    r.lang = 'en-IN';
    r.interimResults = true;
    r.onresult = (e) => {
      const transcript = Array.from(
        { length: e.results.length },
        (_, i) => e.results[i]?.[0]?.transcript ?? '',
      ).join(' ');
      setText(transcript);
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recog.current = r;
    setListening(true);
    r.start();
  };

  const conf = preview?.confidence ?? 0;
  return (
    <div className="palette-backdrop" onClick={close} role="presentation">
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Tell MorphOps what you are trying to do"
        onClick={(e: { stopPropagation(): void }) => e.stopPropagation()}
      >
        <div className="palette__input">
          <Icon name="sparkle" />
          <input
            ref={input}
            autoFocus
            value={text}
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              setText(e.target.value);
              setCursor(-1);
              if (clarification) store.set({ clarification: null });
            }}
            onKeyDown={onKey}
            placeholder="What are you trying to do? e.g. investigate HDFC UPI failures since 2pm"
            aria-label="Describe your task"
            aria-describedby="palette-preview"
            role="combobox"
            aria-expanded={list.length > 0}
            aria-controls="palette-list"
            aria-activedescendant={cursor >= 0 ? `sugg-${cursor}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          {Speech && (
            <button
              type="button"
              className={clsx('iconbtn', listening && 'is-on')}
              onClick={toggleVoice}
              aria-pressed={listening}
              aria-label={listening ? 'Stop voice input' : 'Speak your task'}
            >
              <Icon name="mic" />
            </button>
          )}
          <kbd className="hide-sm">Esc</kbd>
        </div>

        <div id="palette-preview" className="palette__preview" aria-live="polite">
          {clarification ? (
            <div className="clarify">
              <p>
                <Icon name="info" size={16} /> I’m not sure what you mean by “{clarification.query}
                ”. Which of these?
              </p>
              <div className="chips">
                {[clarification.intent, ...clarification.alternatives.map((a) => a.intent)]
                  .filter((v, i, arr) => arr.indexOf(v) === i)
                  .slice(0, 3)
                  .map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="chip chip--choice"
                      onClick={() => chooseClarification(id)}
                    >
                      {intentLabel(id)}
                    </button>
                  ))}
              </div>
              <p className="hint">Your choice is remembered for phrases like this.</p>
            </div>
          ) : preview ? (
            <div className="intent-preview">
              <span className="intent-preview__label">
                {preview.needsClarification ? 'Unclear — will ask' : intentLabel(preview.intent)}
                {preview.modifiers.map((m) => (
                  <span key={m} className="tag tag--accent">
                    + {intentLabel(m)}
                  </span>
                ))}
              </span>
              <span
                className="confidence"
                title={`Confidence ${pct(conf, 0)} (clarify below ${pct(CLARIFY_THRESHOLD, 0)})`}
              >
                <span
                  className={clsx('confidence__bar', conf < CLARIFY_THRESHOLD ? 'is-low' : 'is-ok')}
                  style={{ width: `${Math.round(conf * 100)}%` }}
                />
              </span>
              <span className="mono muted">{pct(conf, 0)}</span>
              {preview.entities.length > 0 && (
                <span className="chips">
                  {preview.entities.map((e) => (
                    <span key={e.type + e.value} className="chip chip--entity">
                      <span className="muted">{e.type}</span> {e.label}
                    </span>
                  ))}
                </span>
              )}
            </div>
          ) : (
            <p className="muted">
              Type a goal in plain English. MorphOps detects the task, pulls out banks, methods,
              times and amounts, then rebuilds the workspace.
            </p>
          )}
        </div>

        {!clarification && (
          <ul className="palette__list" id="palette-list" role="listbox" aria-label="Suggestions">
            {list.map((s, i) => (
              <li key={s} id={`sugg-${i}`} role="option" aria-selected={i === cursor}>
                <button
                  type="button"
                  className={clsx('palette__item', i === cursor && 'is-active')}
                  onClick={() => void submit(s)}
                  onMouseEnter={() => setCursor(i)}
                >
                  <Icon name="arrowRight" size={15} /> {s}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="palette__foot muted">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> choose · <kbd>Enter</kbd> morph
          </span>
          <span>{busy ? 'Resolving…' : 'Offline NLU · no API key needed'}</span>
        </div>
      </div>
    </div>
  );
}
