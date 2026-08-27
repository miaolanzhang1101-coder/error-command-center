import { useEffect, useMemo, useRef, useState } from "react";
import { pipelines, type Pipeline, type Status } from "./data";
import { I } from "./icons";

export type Tab = "All" | "Failed" | "Pending" | "Success";
type Mode = "type" | "status" | "priority";

const firstFailed = pipelines.find((p) => p.status === "Failed")!;

const typeLabel: Record<string, string> = {
  streaming: "Streaming", batch: "Batch", etl: "ETL", migration: "Migration",
};
const typeOrder = ["streaming", "batch", "etl", "migration"];
const statusOrder: Status[] = ["Failed", "Pending", "Approved", "Success"];
const priorityFor = (s: Status) =>
  s === "Failed" ? "L1 - Immediate action" : s === "Pending" ? "L2 - Monitored" : "L3 - Reference";
const priorityOrder = ["L1 - Immediate action", "L2 - Monitored", "L3 - Reference"];

interface Row {
  key: string;
  label: string;
  sub?: string;
  status?: Status;
  glyph: "action" | "pipeline";
  run: () => void;
}
interface Group { title: string; rows: Row[]; }

export default function CommandPalette({
  open, onClose, onOpenPipeline, onCreate, onAsk, extra = [],
}: {
  open: boolean;
  onClose: () => void;
  onOpenPipeline: (p: Pipeline) => void;
  onFilterSummary: (tab: Tab) => void;
  onDebug: (p: Pipeline) => void;
  onCreate: () => void;
  onAsk: () => void;
  extra?: Pipeline[];
}) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("type");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) { setQuery(""); setActive(0); setTimeout(() => inputRef.current?.focus(), 20); }
  }, [open]);

  const groups = useMemo<Group[]>(() => {
    const q = query.trim().toLowerCase();
    const close = (fn: () => void) => () => { fn(); onClose(); };

    // Quick actions (Debug latest failure + Show failed pipelines removed)
    const actionList: Row[] = [
      { key: "a-create", label: "Create new pipeline", sub: "guided checklist", glyph: "action", run: close(onCreate) },
      { key: "a-ask", label: "Ask AI about a pipeline", sub: "diagnose a failure", glyph: "action", run: close(onAsk) },
      { key: "a-open", label: "Open latest failure", sub: firstFailed.name, glyph: "action", run: close(() => onOpenPipeline(firstFailed)) },
    ];
    const actions: Row[] = actionList.filter((a) => !q || a.label.toLowerCase().includes(q));

    const matched = [...extra, ...pipelines].filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.kind.toLowerCase().includes(q)
    );

    const toRow = (p: Pipeline): Row => ({
      key: p.id, label: p.name, sub: `${p.run} - ${p.kind}`, status: p.status,
      glyph: "pipeline", run: close(() => onOpenPipeline(p)),
    });

    const buckets = new Map<string, Row[]>();
    const keyer =
      mode === "type" ? (p: Pipeline) => typeLabel[p.kind] ?? p.kind
      : mode === "status" ? (p: Pipeline) => p.status
      : (p: Pipeline) => priorityFor(p.status);
    for (const p of matched) {
      const k = keyer(p);
      (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(toRow(p));
    }

    const order =
      mode === "type" ? typeOrder.map((k) => typeLabel[k])
      : mode === "status" ? statusOrder as string[]
      : priorityOrder;

    const grouped: Group[] = order
      .filter((title) => buckets.has(title))
      .map((title) => ({ title, rows: buckets.get(title)! }));

    const out: Group[] = [];
    if (actions.length) out.push({ title: "Quick actions", rows: actions });
    out.push(...grouped);
    return out;
  }, [query, mode, extra, onClose, onOpenPipeline, onCreate, onAsk]);

  const flat = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  useEffect(() => { if (active > flat.length - 1) setActive(0); }, [flat, active]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, flat.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
      else if (e.key === "Enter") { e.preventDefault(); flat[active]?.run(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, flat, active, onClose]);

  if (!open) return null;

  let idx = -1;
  return (
    <div className="cmdk-scrim" onClick={onClose}>
      <div className="cmdk" onClick={(e) => e.stopPropagation()}>
        <div className="cmdk-top">
          <span className="cmdk-crumb">Workspace</span>
          <span className="crumb-sep">&rsaquo;</span>
          <span className="cmdk-crumb strong">Pipelines</span>
          <span className="cmdk-kbd">Cmd K</span>
          <span className="cmdk-x" onClick={onClose}>&times;</span>
        </div>

        <div className="cmdk-search">
          {I.search}
          <input
            ref={inputRef}
            placeholder="Search pipelines, types, or actions..."
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          />
        </div>

        <div className="cmdk-modes">
          <span className="cmdk-modes-label">Group by</span>
          {(["type", "status", "priority"] as Mode[]).map((m) => (
            <button key={m} className={`cmdk-mode ${mode === m ? "active" : ""}`} onClick={() => { setMode(m); setActive(0); }}>
              {m[0].toUpperCase() + m.slice(1)}
            </button>
          ))}
        </div>

        <div className="cmdk-list">
          {flat.length === 0 && (
            <div className="cmdk-empty">No pipelines or actions match "{query}".</div>
          )}
          {groups.map((g) => (
            <div className="cmdk-group" key={g.title}>
              <div className="cmdk-group-head">{g.title}</div>
              {g.rows.map((r) => {
                idx += 1;
                const isActive = idx === active;
                const rowIdx = idx;
                return (
                  <button
                    key={r.key}
                    className={`cmdk-row ${isActive ? "active" : ""}`}
                    onMouseMove={() => setActive(rowIdx)}
                    onClick={r.run}
                  >
                    {r.glyph === "pipeline" ? (
                      <span className={`cmdk-dot ${r.status}`} />
                    ) : (
                      <span className="cmdk-ico">{I.activity}</span>
                    )}
                    <span className="cmdk-label mono">{r.label}</span>
                    {r.sub && <span className="cmdk-sub">{r.sub}</span>}
                    {isActive && <span className="cmdk-enter">Enter</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="cmdk-foot">
          <span><b>Up/Dn</b> navigate</span>
          <span><b>Enter</b> open</span>
          <span><b>esc</b> close</span>
          <span className="cmdk-foot-right">{flat.length} results</span>
        </div>
      </div>
    </div>
  );
}