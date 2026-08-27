import type { ReactNode } from "react";
import { I } from "./icons";
import type { AlertSev, Health, LogLevel } from "./data";

/* ---------- Severity system (shared by logs + alerts) ----------
   Accessibility: every severity is conveyed by ICON + TEXT LABEL, never colour alone. */
type Sev = AlertSev | LogLevel;
const sevMeta: Record<Sev, { label: string; icon: ReactNode }> = {
  critical: { label: "Critical", icon: I.alert },
  error:    { label: "Error",    icon: I.alert },
  warning:  { label: "Warning",  icon: I.warn },
  warn:     { label: "Warn",     icon: I.warn },
  info:     { label: "Info",     icon: I.info },
  debug:    { label: "Debug",    icon: I.bug },
};

export function SevBadge({ level }: { level: Sev }) {
  const m = sevMeta[level];
  return (
    <span className={`sev sev-${level}`}>
      <span className="sev-ico" aria-hidden="true">{m.icon}</span>
      {m.label}
    </span>
  );
}

/* ---------- Health pill (APM services) ---------- */
const healthMeta: Record<Health, { label: string; icon: ReactNode }> = {
  healthy:  { label: "Healthy",  icon: I.check },
  degraded: { label: "Degraded", icon: I.warn },
  down:     { label: "Down",     icon: I.alert },
};
export function HealthPill({ state }: { state: Health }) {
  const m = healthMeta[state];
  return (
    <span className={`health health-${state}`}>
      <span className="health-ico" aria-hidden="true">{m.icon}</span>
      {m.label}
    </span>
  );
}

/* ---------- Stat card ---------- */
export function Stat({
  label, value, sub, tone = "plain",
}: {
  label: string; value: string; sub?: string;
  tone?: "plain" | "good" | "warn" | "bad";
}) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className={`stat-sub tone-${tone}`}>{sub}</div>}
    </div>
  );
}

/* ---------- Panel wrapper ---------- */
export function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="obs-panel">
      <div className="obs-panel-head">
        <h2 className="obs-panel-title">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}