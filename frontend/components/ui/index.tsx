"use client";

import { AlertCircle, CheckCircle2, Inbox, Info, LoaderCircle, TriangleAlert, X } from "lucide-react";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useId,
  useRef,
} from "react";
import { createPortal } from "react-dom";

const variants = {
  primary: "bg-brand text-white shadow-xs hover:bg-brand-press hover:shadow-brand active:bg-brand-press active:scale-[0.985]",
  secondary: "border border-line bg-surface text-ink hover:border-edge hover:bg-subtle active:bg-line active:scale-[0.985]",
  ghost: "text-muted hover:bg-subtle hover:text-ink active:bg-line",
  danger: "bg-danger-soft text-danger border border-danger/25 hover:bg-danger hover:text-white active:scale-[0.985]",
};

const sizes = {
  sm: "min-h-9 px-3 text-xs",
  md: "min-h-11 px-4 text-sm",
  lg: "min-h-12 px-6 text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon = false,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
  /** Faqat ikonkali tugma: aria-label bering. */
  icon?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || loading}
      aria-busy={loading}
      className={`inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-52 disabled:shadow-none ${icon ? "size-11 shrink-0" : sizes[size]} ${variants[variant]} ${className}`}
    >
      {loading ? <><LoaderCircle size={17} aria-hidden className="animate-spin" /> Kuting...</> : children}
    </button>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
        {label}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note && `${id}-note` })}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-xs font-medium ${error ? "text-danger" : "text-muted"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

type FieldProps = { label: string; error?: string; hint?: string };

export function TextField({
  label,
  error,
  hint,
  leading,
  className = "",
  ...props
}: FieldProps & { leading?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(field) =>
        leading ? (
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted">{leading}</span>
            <input {...props} {...field} className={`control pl-10.5 ${className}`} />
          </div>
        ) : (
          <input {...props} {...field} className={`control ${className}`} />
        )
      }
    </Field>
  );
}

export function SelectField({
  label,
  error,
  hint,
  className = "",
  ...props
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(field) => <select {...props} {...field} className={`control ${className}`} />}
    </Field>
  );
}

export function Checkbox({
  label,
  ...props
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink has-disabled:cursor-not-allowed has-disabled:opacity-55">
      <input type="checkbox" {...props} className="size-4.5 shrink-0 rounded accent-brand" />
      {label}
    </label>
  );
}

export function TextArea({
  label,
  error,
  hint,
  className = "",
  ...props
}: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(field) => <textarea rows={3} {...props} {...field} className={`control ${className}`} />}
    </Field>
  );
}

export function Pager({
  data,
  page,
  onPage,
}: {
  data?: { count: number; next: string | null; previous: string | null };
  page: number;
  onPage: (page: number) => void;
}) {
  if (!data) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted tabular-nums">
        Jami: <b className="font-semibold text-ink">{data.count}</b>
      </p>
      {(data.next || data.previous) && (
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" disabled={!data.previous} onClick={() => onPage(page - 1)}>
            Oldingi
          </Button>
          <span className="min-w-9 text-center text-sm font-bold text-ink tabular-nums">{page}</span>
          <Button variant="secondary" size="sm" disabled={!data.next} onClick={() => onPage(page + 1)}>
            Keyingi
          </Button>
        </div>
      )}
    </div>
  );
}

/** Keng jadval telefonda o'z ichida suriladi, sahifa emas. */
export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="glass overflow-x-auto rounded-card">
      <table className="w-full text-left text-sm max-sm:text-xs [&_td]:px-4 [&_td]:py-3.5 max-sm:[&_td]:px-3 max-sm:[&_td]:py-2.5 [&_th]:px-4 [&_th]:py-3 max-sm:[&_th]:px-3">
        <thead className="border-b border-line bg-canvas/75 text-xs tracking-wider text-muted uppercase">
          <tr>
            {head.map((cell, index) => (
              <th key={index} scope="col" className="font-bold whitespace-nowrap">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/70 [&_tr]:transition-colors [&_tr:hover]:bg-subtle/60">{children}</tbody>
      </table>
    </div>
  );
}

export type Tone = "neutral" | "success" | "danger" | "accent" | "gold" | "sky";

const badgeTones: Record<Tone, string> = {
  neutral: "bg-subtle text-ink",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  accent: "bg-accent-soft text-accent-deep",
  gold: "bg-gold-soft text-gold-deep",
  sky: "bg-sky-soft text-sky-deep",
};

const dotTones: Record<Tone, string> = {
  neutral: "bg-muted",
  success: "bg-success",
  danger: "bg-danger",
  accent: "bg-accent",
  gold: "bg-gold",
  sky: "bg-sky",
};

export function Badge({ tone = "neutral", dot = false, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${badgeTones[tone]}`}>
      {dot && <span aria-hidden className={`size-1.5 rounded-full ${dotTones[tone]}`} />}
      {children}
    </span>
  );
}

const alertStyles = {
  danger: { wrap: "bg-danger-soft text-danger border-danger/20", icon: AlertCircle },
  success: { wrap: "bg-success-soft text-success border-success/20", icon: CheckCircle2 },
  warning: { wrap: "bg-gold-soft text-gold-deep border-gold/25", icon: TriangleAlert },
  info: { wrap: "bg-sky-soft text-sky-deep border-sky/20", icon: Info },
};

export function Alert({ tone = "danger", children }: { tone?: keyof typeof alertStyles; children: ReactNode }) {
  const { wrap, icon: Icon } = alertStyles[tone];
  return (
    <div role="alert" className={`flex items-start gap-2.5 rounded-control border px-4 py-3 text-sm font-medium ${wrap}`}>
      <Icon size={18} aria-hidden className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-[1.75rem] leading-tight font-extrabold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Yuklanish, xato va bo'sh holatlarni bir xil ko'rsatadi. */
export function DataState({
  query,
  empty,
  children,
}: {
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
  empty?: string | false;
  children: ReactNode;
}) {
  if (query.isPending) {
    return (
      <div role="status" className="glass h-40 animate-pulse rounded-card">
        <span className="sr-only">Yuklanmoqda</span>
      </div>
    );
  }
  if (query.error) {
    return (
      <div className="glass space-y-4 rounded-card p-6">
        <Alert>{query.error.message}</Alert>
        <Button variant="secondary" onClick={() => query.refetch()}>
          Qayta yuklash
        </Button>
      </div>
    );
  }
  if (empty) {
    return (
      <div className="glass grid justify-items-center gap-3 rounded-card p-10 text-center text-muted">
        <span className="grid size-12 place-items-center rounded-2xl bg-subtle text-muted"><Inbox size={24} aria-hidden /></span>
        <p className="font-medium">{empty}</p>
      </div>
    );
  }
  return children;
}

/** `body`ga chiqariladi: sahifa formasi ichidan ochilsa ham oynadagi forma mustaqil yuboriladi. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog?.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      onSubmit={(event) => event.stopPropagation()}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[92dvh] w-[min(42rem,calc(100vw-1.5rem))] rounded-panel border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-3.5">
        <h2 id={titleId} className="text-lg font-extrabold">
          {title}
        </h2>
        <Button variant="ghost" onClick={onClose} aria-label="Yopish" icon>
          <X size={20} />
        </Button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>,
    document.body,
  );
}
