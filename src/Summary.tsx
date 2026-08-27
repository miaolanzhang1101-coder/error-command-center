import { useMemo } from "react";
import { pipelines, troubleGroups, metrics, isMine, type Pipeline, type StageState } from "./data";
import { I } from "./icons";

const stageGlyph: Record<StageState, string> = { ok: "\u2713", error: "\u2715", warn: "!", skipped: "\u2013" };
export type Tab = "All" | "Failed" | "Pending" | "Success";
export type Scope = "mine" | "team";

function Sparkline({ seed, muted }: { seed: number; muted?: boolean }) {
  const pts = useMemo(() => {
    let s = seed * 9301 + 49297;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    return Array.from({ length: 10 }, (_, i) => `${i * 5},${14 - rnd() * 12}`).join(" ");
  }, [seed]);
  return (
    <svg className="spark" viewBox="0 0 46 14" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={muted ? "#4a536b" : "var(--violet-soft)"}
        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Summary({
  tab, setTab, query, scope, extra = [], onOpenStatus, onDebug,
}: {
  tab: Tab;
  setTab: (t: Tab) => void;
  query: string;
  scope: Scope;
  extra?: Pipeline[];
  onOpenStatus: (p: Pipeline) => void;
  onDebug: (p: Pipeline) => void;
}) {
  const all = useMemo(() => [...extra, ...pipelines], [extra]);
  const scoped = useMemo(() => (scope === "mine" ? all.filter(isMine) : all), [all, scope]);

  const counts = useMemo(() => {
    const c = { All: scoped.length, Failed: 0, Pending: 0, Success: 0 } as Record<Tab, number>;
    for (const p of scoped) if (p.status in c) (c as any)[p.status]++;
    return c;
  }, [scoped]);

  const rows = useMemo(
    () =>
      scoped.filter((p) => {
        const byTab = tab === "All" ? true : p.status === tab;
        const byQuery = p.name.toLowerCase().includes(query.toLowerCase());
        return byTab && byQuery;
      }),
    [scoped, tab, query]
  );

  return (
    <div className="body">
      <div className="content">
        <section className="metrics">
          {metrics.map((m) => (
            <div className="metric" key={m.label}>
              <div className="metric-label">{m.label}</div>
              <div className="metric-value">{m.value}</div>
              <div className={`metric-sub ${m.tone === "warn" ? "warn" : ""}`}>
                {m.tone === "warn" && <>{I.warn} </>}{m.sub}
              </div>
            </div>
          ))}
        </section>

        <section className="panel">
          <div className="panel-head">
            <span className="panel-title">Pipeline Instance</span>
            <div className="tabs">
              {(["All", "Failed", "Pending", "Success"] as Tab[]).map((t) => (
                <span key={t} className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
                  {t} <span className="n">{counts[t]}</span>
                </span>
              ))}
            </div>
            <span className="sort">Most Recent {I.chevron}</span>
          </div>

          <div className="thead">
            <span>Pipeline</span><span>Status</span><span>Duration</span>
            <span>Last Updated</span><span>Stages</span><span />
          </div>

          {rows.map((p) => (
            <div className="trow" key={p.id} onClick={() => onOpenStatus(p)}>
              <div>
                <div className="p-name mono">{p.name}</div>
                <div className="p-meta"><span className="run">{p.run}</span> - {p.kind} - <span className="owner">@{p.owner}</span></div>
              </div>
              <div><span className={`pill ${p.status}`}><span className="d" />{p.status}</span></div>
              <div className="dur">{p.duration}</div>
              <div className="upd">{I.clock}{p.updated}</div>
              <div className="stages">
                {p.stages.map((s, i) => (<span className={`stage ${s}`} key={i}>{stageGlyph[s]}</span>))}
              </div>
              <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                {p.status === "Failed" && (
                  <>
                    <button className="btn debug" onClick={() => onDebug(p)}>Debug</button>
                    <button className="btn">Retry</button>
                  </>
                )}
                {p.status === "Pending" && (
                  <>
                    {p.failure && <button className="btn debug" onClick={() => onDebug(p)}>Debug</button>}
                    <button className="btn">Cancel</button>
                  </>
                )}
              </div>
            </div>
          ))}

          {rows.length === 0 && (
            <div style={{ padding: "40px 18px", color: "var(--tx-mute)", fontSize: 13 }}>
              {scope === "mine"
                ? "None of your pipelines match this filter. Switch to Team to see the whole fleet."
                : `No pipelines match "${query}".`}
            </div>
          )}
        </section>
      </div>

      <aside className="side">
        <div className="side-head">
          <span className="side-title">Troubleshooting</span>
          <span className="side-edit">Edit</span>
        </div>
        <div className="side-filter">{I.search}<input placeholder="Filter pipelines..." /></div>
        <div className="side-scroll">
          {troubleGroups.map((g) => (
            <div className="group" key={g.label}>
              <div className="group-head">{I.activity}<span>{g.label}</span><span className="count">{g.count}</span></div>
              {g.items.map((it, i) => {
                const match = all.find((p) => p.name === it.name && (p.status === "Failed" || p.failure));
                return (
                  <div className={`trouble ${it.muted ? "muted" : ""}`} key={it.name}
                    onClick={() => match && onDebug(match)}>
                    <span className="t-name mono">{it.name}</span>
                    <Sparkline seed={i + g.label.length} muted={it.muted} />
                    <span className="t-err">{it.errors} err</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}