"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { type InputHTMLAttributes, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

export function Switch({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink has-disabled:cursor-not-allowed has-disabled:opacity-55">
      <input type="checkbox" role="switch" {...props} className="peer sr-only" />
      <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full bg-edge transition-colors peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-5" />
      {label}
    </label>
  );
}

export function Radio({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink has-disabled:cursor-not-allowed has-disabled:opacity-55">
      <input type="radio" {...props} className="size-4.5 shrink-0 accent-brand" />
      {label}
    </label>
  );
}

export function Tabs({ label, items }: { label: string; items: { name: string; content: ReactNode }[] }) {
  const [active, setActive] = useState(0);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = (active + step + items.length) % items.length;
    setActive(next);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[next].focus();
  }
  return (
    <div>
      <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="no-bar flex gap-6 overflow-x-auto border-b border-line">
        {items.map(({ name }, index) => (
          <button key={name} type="button" role="tab" id={`${id}-tab-${index}`} aria-selected={index === active} aria-controls={`${id}-panel`} tabIndex={index === active ? 0 : -1} onClick={() => setActive(index)} className="-mb-px min-h-11 border-b-2 border-transparent text-sm font-bold whitespace-nowrap text-muted transition-colors hover:text-ink aria-selected:border-brand aria-selected:text-ink">
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} className="pt-4">{items[active].content}</div>
    </div>
  );
}

/** Yon tomondan chiqadigan oyna: telefon menyusi va filtrlar uchun. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-0 ml-auto h-dvh max-h-none w-[min(22rem,88vw)] max-w-none border-l border-line bg-surface p-0 text-ink shadow-2xl transition-transform duration-300 backdrop:bg-black/55 backdrop:backdrop-blur-xs starting:translate-x-full"
    >
      <div className="flex min-h-full flex-col">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface py-3 pr-2.5 pl-5">
          <h2 id={titleId} className="text-lg font-extrabold">{title}</h2>
          <button type="button" aria-label="Yopish" onClick={onClose} className="grid size-11 place-items-center rounded-control text-muted transition-colors hover:bg-subtle hover:text-ink"><X size={20} /></button>
        </div>
        <div className="flex-1 p-5">{children}</div>
      </div>
    </dialog>,
    document.body,
  );
}

/** Tashqariga bosilsa yoki Esc bosilsa yopiladi: buni brauzerning `popover`i bajaradi. */
export function Dropdown({ label, items }: { label: string; items: { name: string; onSelect: () => void; danger?: boolean }[] }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  function place() {
    const box = button.current?.getBoundingClientRect();
    if (box && menu.current) {
      menu.current.style.top = `${box.bottom + 6}px`;
      menu.current.style.left = `${Math.max(8, Math.min(box.left, innerWidth - 232))}px`;
    }
  }
  return (
    <>
      <button ref={button} type="button" popoverTarget={id} onClick={place} className="inline-flex min-h-11 items-center gap-2 rounded-control border border-line bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:border-edge hover:bg-subtle">
        {label} <ChevronDown size={16} aria-hidden className="text-muted" />
      </button>
      <div ref={menu} id={id} popover="auto" className="m-0 w-56 rounded-card border border-line bg-raised p-1.5 text-ink shadow-lift">
        {items.map(({ name, onSelect, danger }) => (
          <button key={name} type="button" onClick={() => { menu.current?.hidePopover(); onSelect(); }} className={`flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm font-semibold transition-colors hover:bg-subtle ${danger ? "text-danger" : ""}`}>{name}</button>
        ))}
      </div>
    </>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block animate-pulse rounded-control bg-subtle ${className}`} />;
}

// ---------- Qisqa xabar

let message: { id: number; text: string } | null = null;
const listeners = new Set<() => void>();

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export function toast(text: string) {
  message = { id: (message?.id ?? 0) + 1, text };
  listeners.forEach((notify) => notify());
}

/** Do'kon va ERP qobig'ida bittadan turadi. */
export function ToastHost() {
  const current = useSyncExternalStore(subscribe, () => message, () => null);
  const [closed, setClosed] = useState(0);
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setClosed(current.id), 3500);
    return () => clearTimeout(timer);
  }, [current]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 grid justify-items-center px-4 sm:bottom-8">
      {current && current.id > closed && (
        <p key={current.id} className="flex items-center gap-2.5 rounded-full bg-graphite px-5 py-3 text-sm font-semibold text-white shadow-lift transition duration-200 starting:translate-y-3 starting:opacity-0 dark:border dark:border-edge dark:bg-raised">
          <span className="grid size-5 place-items-center rounded-full bg-success/20 text-[#63d2ab]"><Check size={13} strokeWidth={3} aria-hidden /></span>
          {current.text}
        </p>
      )}
    </div>
  );
}
