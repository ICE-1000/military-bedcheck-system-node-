import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { statusOf, type Tone } from "@/lib/status";

export function PageHeader({
  crumbs = [],
  title,
  description,
  actions,
}: {
  crumbs?: { href?: string; label: string }[];
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="c-pagehead">
      <div>
        <nav className="c-crumbs" aria-label="Breadcrumb">
          <Link href="/admin">Console</Link>
          {crumbs.map((c) => (
            <span key={c.label} className="flex gap-1.5">
              <span aria-hidden>/</span>
              {c.href ? <Link href={c.href}>{c.label}</Link> : <span>{c.label}</span>}
            </span>
          ))}
        </nav>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  footer,
  className = "",
  bodyClass = "c-card__body",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={`c-card ${className}`}>
      {title && (
        <div className="c-card__head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div className="flex gap-2">{actions}</div>}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
      {footer && <div className="c-card__foot">{footer}</div>}
    </section>
  );
}

export function Badge({ tone, children, plain }: { tone: Tone; children: ReactNode; plain?: boolean }) {
  return <span className={`c-badge c-badge--${tone}${plain ? " c-badge--plain" : ""}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const s = statusOf(status);
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const ALERT_ICON: Record<string, IconName> = { info: "info", ok: "check", warn: "alert", bad: "alert" };

export function Alert({ kind, children }: { kind: "info" | "ok" | "warn" | "bad"; children: ReactNode }) {
  return (
    <div className={`c-alert c-alert--${kind}`} role={kind === "bad" ? "alert" : "status"}>
      <Icon name={ALERT_ICON[kind]!} />
      <div>{children}</div>
    </div>
  );
}

export function Kpi({
  label,
  value,
  note,
  tone,
  onClick,
  pressed,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: string;
  onClick?: () => void;
  pressed?: boolean;
}) {
  const style = tone ? ({ "--tone": tone } as React.CSSProperties) : undefined;
  const body = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </>
  );
  return onClick ? (
    <button type="button" className="c-kpi" style={style} onClick={onClick} aria-pressed={pressed}>
      {body}
    </button>
  ) : (
    <div className="c-kpi" style={style}>
      {body}
    </div>
  );
}

export function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="c-field">
      <span>
        {label}
        {required && <em aria-hidden>*</em>}
      </span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="c-search">
      <Icon name="search" />
      <input
        type="search"
        className="c-input c-input--sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </div>
  );
}

export function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  allLabel?: string;
}) {
  return (
    <label>
      <span>{label}</span>
      <select className="c-input c-input--sm" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function optionsFrom<T>(rows: T[], pick: (r: T) => string | null | undefined) {
  const seen = new Set<string>();
  for (const r of rows) {
    const v = pick(r);
    if (v) seen.add(v);
  }
  return [...seen]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((v) => ({ value: v, label: v }));
}
