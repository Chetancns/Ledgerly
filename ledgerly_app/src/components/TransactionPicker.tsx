import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SelectOption } from "./NeumorphicSelect";

type Props = {
  label: string;
  value: string;
  options: SelectOption[];
  placeholder: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export default function TransactionPicker({ label, value, options, placeholder, onChange, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [viewport, setViewport] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);
  const filtered = options.filter((option) => option.label.toLowerCase().includes(search.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return;
    const updateViewport = () => {
      const current = window.visualViewport;
      setViewport(current ? {
        top: current.offsetTop, left: current.offsetLeft, width: current.width, height: current.height,
      } : { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight });
    };
    updateViewport();
    window.visualViewport?.addEventListener("resize", updateViewport);
    window.visualViewport?.addEventListener("scroll", updateViewport);
    window.addEventListener("resize", updateViewport);
    dialog.current?.focus();
    const triggerElement = trigger.current;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        setSearch("");
      } else if (event.key === "Tab" && dialog.current) {
        const elements = Array.from(dialog.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)"));
        if (!elements.length) return;
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey, true);
    return () => {
      window.visualViewport?.removeEventListener("resize", updateViewport);
      window.visualViewport?.removeEventListener("scroll", updateViewport);
      window.removeEventListener("resize", updateViewport);
      document.removeEventListener("keydown", handleKey, true);
      triggerElement?.focus();
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    setSearch("");
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={`${label}: ${selected?.label || placeholder}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--input-border)] bg-[var(--input-bg)] px-4 py-3 text-left text-[var(--input-text)] disabled:opacity-50"
      >
        <span className="min-w-0 break-words">{selected?.label || placeholder}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div
          className="fixed z-[10000] flex items-end justify-center bg-black/55 sm:items-center sm:p-4"
          style={viewport ? { top: viewport.top, left: viewport.left, width: viewport.width, height: viewport.height } : { inset: 0 }}
          onClick={close}
        >
          <div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-label={`Select ${label.toLowerCase()}`}
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xl outline-none sm:rounded-2xl"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            <div className="flex items-center justify-between gap-3 p-4">
              <h3 className="text-lg font-semibold">Select {label.toLowerCase()}</h3>
              <button type="button" onClick={close} className="min-h-[44px] rounded-lg px-3" aria-label={`Close ${label.toLowerCase()} picker`}>Close</button>
            </div>
            <div className="px-4 pb-3">
              <input
                type="search"
                aria-label={`Search ${label.toLowerCase()}`}
                placeholder="Search (optional)"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3 text-base text-[var(--input-text)]"
              />
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4">
              {filtered.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  aria-pressed={option.value === value}
                  onClick={() => { onChange(option.value); close(); }}
                  className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-card-hover)]"
                >
                  <span className="min-w-0 break-words">{option.label}</span>
                  {option.value === value && <span aria-hidden="true">✓</span>}
                </button>
              ))}
              {filtered.length === 0 && <p className="px-3 py-4 text-sm text-[var(--text-muted)]">No matching choices.</p>}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
