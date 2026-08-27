import { useMemo, useState } from "react";
import { services, apmStats, logs, alerts, type LogLevel } from "./data";
import { SevBadge, HealthPill, Stat, Panel } from "./ui";
import { I } from "./icons";

export default function Observability() {
  return (
    <div className="obs-wrap">
      <header className="obs-head">
        <div>
          <div className="obs-eyebrow">Observability</div>
          <h1 className="obs-title">Platform health</h1>
        </div>
        <div className="obs-legend">APM &middot; Logs &middot; Warnings, combined</div>
      </header>

      <div className="obs-body">
        {/* APM stat cards - full width */}
        <div className="stat-row">
          {apmStats.map((s) => <Stat key={s.label} label={s.label} value={s.value} sub={s.sub} tone={s.tone} />)}
        </div>

        {/* multi-panel grid: services + logs on the left, warnings on the right */}
        <div className="obs-grid">
          <div className="obs-col">
            <ApmServices />
            <LogStream />
          </div>
          <div className="obs-col">
            <WarningPanel />
          </div>
        </div>
      </div>
    </div>
  );
}

function ApmServices() {
  return (
    <Panel title="APM - services">
      <div className="obs-table" role="table" aria-label="Service performance">
        <div className="obs-tr obs-th" role="row">
          <span role="columnheader">Service</span>
          <span role="columnheader">Health</span>
          <span role="columnheader">p50</span>
          <span role="columnheader">p95</span>
          <span role="columnheader">Error rate</span>
          <span role="columnheader">Throughput</span>
        </div>
        {services.map((s) => (
          <div className="obs-tr" role="row" key={s.name}>
            <span role="cell"><span className="mono svc-name">{s.name}</span><span className="svc-kind">{s.kind}</span></span>
            <span role="cell"><HealthPill state={s.health} /></span>
            <span role="cell" className="num">{s.p50}</span>
            <span role="cell" className="num">{s.p95}</span>
            <span role="cell" className={`num ${parseFloat(s.err) >= 5 ? "num-bad" : parseFloat(s.err) >= 1 ? "num-warn" : ""}`}>{s.err}</span>
            <span role="cell" className="num">{s.rpm}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function LogStream() {
  const [level, setLevel] = useState<LogLevel | "all">("all");
  const [q, setQ] = useState("");
  const rows = useMemo(
    () => logs.filter((l) => (level === "all" || l.level === level) && (!q || (l.msg + l.svc).toLowerCase().includes(q.toLowerCase()))),
    [level, q]
  );
  const levels: (LogLevel | "all")[] = ["all", "error", "warn", "info", "debug"];

  return (
    <Panel
      title="Log stream"
      actions={
        <div className="logs-tools">
          <div className="logs-filters" role="group" aria-label="Filter by level">
            {levels.map((lv) => (
              <button key={lv} className={`logs-filter ${level === lv ? "on" : ""}`} aria-pressed={level === lv} onClick={() => setLevel(lv)}>
                {lv === "all" ? "All" : lv[0].toUpperCase() + lv.slice(1)}
              </button>
            ))}
          </div>
          <div className="logs-search">
            <span aria-hidden="true">{I.search}</span>
            <input aria-label="Search logs" placeholder="Search..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
      }
    >
      <div className="logfeed" role="log" aria-label="Application logs">
        {rows.map((l, i) => (
          <div className={`logrow lvl-${l.level}`} key={i}>
            <span className="log-t mono">{l.t}</span>
            <SevBadge level={l.level} />
            <span className="log-svc mono">{l.svc}</span>
            <span className="log-msg mono">{l.msg}</span>
          </div>
        ))}
        {rows.length === 0 && <div className="obs-empty">No log lines match this filter.</div>}
      </div>
    </Panel>
  );
}

function WarningPanel() {
  const counts = {
    critical: alerts.filter((a) => a.sev === "critical" && a.status === "firing").length,
    warning: alerts.filter((a) => a.sev === "warning" && a.status === "firing").length,
    resolved: alerts.filter((a) => a.status === "resolved").length,
  };
  return (
    <>
      <div className="warn-summary">
        <div className="warn-sum crit"><span className="warn-sum-n">{counts.critical}</span> Critical</div>
        <div className="warn-sum warn"><span className="warn-sum-n">{counts.warning}</span> Warnings</div>
        <div className="warn-sum ok"><span className="warn-sum-n">{counts.resolved}</span> Resolved</div>
      </div>

      <Panel title="Active warnings">
        <ul className="alertlist">
          {alerts.map((a) => (
            <li className={`alertrow ${a.status}`} key={a.id}>
              <SevBadge level={a.sev} />
              <div className="alert-main">
                <div className="alert-title">{a.title} <span className="alert-id mono">{a.id}</span></div>
                <div className="alert-desc">{a.desc}</div>
                <div className="alert-meta">
                  <span className="mono">{a.source}</span> &middot; {a.time}
                </div>
              </div>
              <span className={`alert-status ${a.status}`}>
                <span className="alert-status-dot" aria-hidden="true" />
                {a.status === "firing" ? "Firing" : "Resolved"}
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}