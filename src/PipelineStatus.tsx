import { useCallback, useEffect, useRef, useState } from "react";
import { stageDurationBars, stageRows, type Pipeline } from "./data";
import { I } from "./icons";

type NodeIcon = "grid" | "db" | "panel";
type NodeState = "progress" | "ok" | "error";

interface GNode {
  id: string; eyebrow: string; title: string; meta: string;
  icon: NodeIcon; state: NodeState;
  x: number; y: number; w: number; h: number; root?: boolean;
}
interface GEdge { id: string; from: string; to: string; color: string; }

const nodeIcon = { grid: I.grid, db: I.db, panel: I.panelIco } as const;

const initialNodes: GNode[] = [
  { id: "n0", root: true, eyebrow: "In progress", title: "hdfs_pronto", meta: "10 tasks succeeded \u00B7 11/15 1:00 PM", icon: "grid", state: "progress", x: 0, y: 40, w: 250, h: 92 },
  { id: "n1", eyebrow: "Completed", title: "Rheos-SQL", meta: "10 tasks succeeded \u00B7 11/15 1:00 PM", icon: "db", state: "ok", x: 320, y: 8, w: 330, h: 92 },
  { id: "n2", eyebrow: "In progress", title: "hd-aggregation", meta: "1 task failed \u00B7 11/15 1:00 PM", icon: "panel", state: "error", x: 320, y: 150, w: 330, h: 92 },
];
const initialEdges: GEdge[] = [
  { id: "e1", from: "n0", to: "n1", color: "#5a8ae8" },
  { id: "e2", from: "n0", to: "n2", color: "var(--fail-dot)" },
];

/* compact knowledge base for step-by-step diagnosis */
const diagKb: Record<string, { cause: string; fixes: string[]; retry: string }> = {
  SerdeException: {
    cause: "A producer wrote records with an Avro schema id that isn't registered for this topic, so the consumer can't deserialize them - a schema-registry gap, not a transient error.",
    fixes: ["Register the missing schema (id 512) for orders.v3, or roll the producer back.", "Set subject compatibility to BACKWARD so old consumers keep reading.", "Replay from the last committed offset once resolved - no data loss."],
    retry: "Not yet - a plain retry hits the same missing schema. Register the schema first, then retry from the failed stage.",
  },
  OutOfMemoryError: {
    cause: "An executor ran out of heap while shuffling a ~4.2GB partition. Parallelism is too low for the data volume, so one task holds too much in memory.",
    fixes: ["Repartition upstream to shrink per-task size (2-4x more partitions).", "Raise spark.executor.memory or enable spill-to-disk.", "Add a salt key if the shuffle is skewed to a few hot keys."],
    retry: "Likely fails again at peak. Repartition or raise memory before retrying.",
  },
  TimeoutError: {
    cause: "The load stage couldn't get a warehouse connection within 30s; the warehouse was ~98% saturated. This is downstream contention, not a pipeline bug.",
    fixes: ["Raise the connection-pool ceiling or add backoff-with-jitter.", "Stagger this job away from other heavy writers.", "Check for a long-running lock or vacuum on warehouse-primary."],
    retry: "Reasonable once contention clears - the failure is transient. Prefer automatic retry with exponential backoff.",
  },
};

interface Step { title: string; body: React.ReactNode; }

function buildSteps(node: GNode, f?: Pipeline["failure"]): Step[] {
  if (node.state === "error" && f) {
    const kb = diagKb[f.code];
    const cause = kb?.cause ?? `${f.stage} raised ${f.code}: ${f.message}`;
    const fixes = kb?.fixes ?? ["Inspect the failing stage's logs and inputs.", "Reproduce in staging before retrying."];
    const retry = kb?.retry ?? "Investigate the root cause before retrying.";
    return [
      { title: "1. What failed", body: <p>The <b>{f.stage}</b> stage failed with <span className="diag-code mono">{f.code}</span>.<br />{f.message}</p> },
      { title: "2. Root cause", body: <p>{cause}</p> },
      { title: "3. Evidence", body: <ul className="diag-list"><li>Seen <b>{f.occurrences}x</b> since {f.firstSeen.toLowerCase()}</li><li>Fails at stage <span className="mono">{f.stage}</span></li><li className="mono diag-trace">{f.trace.find((t) => t.startsWith("caused by")) ?? f.trace[0]}</li></ul> },
      { title: "4. How to fix", body: <ol className="diag-list ordered">{fixes.map((x, i) => <li key={i}>{x}</li>)}</ol> },
      { title: "5. Safe to retry?", body: <p>{retry}</p> },
    ];
  }
  return [
    { title: "1. Current state", body: <p>The <b>{node.title}</b> stage is <b>{node.eyebrow.toLowerCase()}</b>. {node.meta}</p> },
    { title: "2. Health check", body: <p>No active errors detected for this stage in the current window. Nothing to remediate right now.</p> },
    { title: "3. Recommendation", body: <p>Keep monitoring throughput and latency. Set an alert if this stage exceeds its SLO.</p> },
  ];
}

/* read-only view of a code snippet with a subtle, accessible error highlight */
function CodeSnippet({ lines, errorLine, code, message }: { lines: string[]; errorLine?: number; code: string; message: string; }) {
  return (
    <div className="code-lines mono">
      {lines.map((line, i) => {
        const isErr = i + 1 === (errorLine ?? -1);
        return (
          <div key={i}>
            <div className={`cp-line ${isErr ? "err" : ""}`}>
              <span className="cp-mark" aria-hidden="true">{isErr ? I.alert : null}</span>
              <span className="cp-ln">{i + 1}</span>
              <span className="cp-code">{isErr && <span className="sr-only">Error on this line: </span>}{line}</span>
            </div>
            {isErr && (
              <div className="cp-annot" role="note">
                <span className="cp-annot-code"><span aria-hidden="true">{I.alert}</span> {code}</span>
                <span className="cp-annot-msg">{message}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function PipelineStatus({
  pipeline, onClose, focusError = false,
}: {
  pipeline: Pipeline;
  onClose: () => void;
  onDebug?: () => void;
  focusError?: boolean;
}) {
  const [nodes, setNodes] = useState<GNode[]>(initialNodes);
  const [edges, setEdges] = useState<GEdge[]>(initialEdges);
  const [selected, setSelected] = useState<string | null>("n2");
  const [seq, setSeq] = useState(3);
  const [pulse, setPulse] = useState(focusError);
  const [codeOpen, setCodeOpen] = useState(true);
  const [linked, setLinked] = useState(false);
  const [stageCode, setStageCode] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [ctx, setCtx] = useState<{ x: number; y: number; node: GNode } | null>(null);
  const [diag, setDiag] = useState<GNode | null>(null);
  const [step, setStep] = useState(0);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const f = pipeline.failure;
  const [code, setCode] = useState<string[]>(f?.snippet ?? (f ? [f.message] : []));
  useEffect(() => { setCode(f?.snippet ?? (f ? [f.message] : [])); }, [pipeline.id]);

  useEffect(() => {
    if (!focusError) return;
    setSelected("n2"); setCodeOpen(true); setPulse(true); setLinked(true);
    const t = setTimeout(() => { setPulse(false); setLinked(false); }, 1600);
    return () => clearTimeout(t);
  }, [focusError]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (ctx) setCtx(null);
      else if (diag) setDiag(null);
      else if (stageCode) { setStageCode(null); setEditing(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ctx, diag, stageCode]);

  const sel = nodes.find((n) => n.id === selected) || null;

  const onPointerDown = (e: React.PointerEvent, n: GNode) => {
    if ((e.target as HTMLElement).closest(".node-del")) return;
    if (e.button === 2) return; // right-click handled by context menu
    setSelected(n.id);
    if (n.state === "error") setCodeOpen(true);
    const rect = wrapRef.current!.getBoundingClientRect();
    drag.current = { id: n.id, dx: e.clientX - rect.left - n.x, dy: e.clientY - rect.top - n.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!drag.current) return;
    const rect = wrapRef.current!.getBoundingClientRect();
    const x = Math.max(0, e.clientX - rect.left - drag.current.dx);
    const y = Math.max(0, e.clientY - rect.top - drag.current.dy);
    setNodes((ns) => ns.map((n) => (n.id === drag.current!.id ? { ...n, x, y } : n)));
  }, []);
  const onPointerUp = () => { drag.current = null; };

  function onNodeContextMenu(e: React.MouseEvent, n: GNode) {
    e.preventDefault();
    setSelected(n.id);
    setCtx({ x: e.clientX, y: e.clientY, node: n });
  }
  function openDiag(n: GNode) { setDiag(n); setStep(0); setCtx(null); setStageCode(null); }

  function addNode() {
    const parent = sel ?? nodes[0];
    const id = "n" + seq;
    const node: GNode = {
      id, eyebrow: "Pending", title: `new_stage_${seq}`, meta: "0 tasks \u00B7 not started",
      icon: "panel", state: "progress",
      x: parent.x + parent.w + 70, y: parent.y + 40, w: 240, h: 84,
    };
    setNodes((ns) => [...ns, node]);
    setEdges((es) => [...es, { id: "e" + id, from: parent.id, to: id, color: "var(--violet-soft)" }]);
    setSeq((s) => s + 1);
    setSelected(id);
  }
  function deleteNode(id: string) {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.from !== id && e.to !== id));
    if (selected === id) setSelected(null);
  }
  function resetCanvas() {
    setNodes(initialNodes); setEdges(initialEdges); setSelected("n2"); setSeq(3);
  }
  function openStageCode(stage: string) { setStageCode(stage); setDiag(null); setSelected("n2"); setLinked(true); setEditing(false); }
  function saveCode() { setEditing(false); setSaved(true); setTimeout(() => setSaved(false), 1600); }

  const pathFor = (e: GEdge) => {
    const a = nodes.find((n) => n.id === e.from), b = nodes.find((n) => n.id === e.to);
    if (!a || !b) return "";
    const sx = a.x + a.w, sy = a.y + a.h / 2, ex = b.x, ey = b.y + b.h / 2;
    const mx = Math.max(sx + 24, (sx + ex) / 2);
    return `M ${sx} ${sy} H ${mx} V ${ey} H ${ex}`;
  };

  const diagSteps = diag ? buildSteps(diag, f) : [];

  return (
    <div className="status-wrap">
      <div className="status-shell">
        <div className="status-header">
          <div>
            <div className="status-h-title mono">{pipeline.name}</div>
            <div className="status-h-sub">{pipeline.run} &middot; {pipeline.kind} &middot; Pipeline Status</div>
          </div>
          <div className="status-h-right">
            <span className="pill-outline"><span className="d" />Failed</span>
            <button className={`btn-blue ${codeOpen ? "on" : ""}`} onClick={() => setCodeOpen((o) => !o)}>
              {codeOpen ? "Hide Debug" : "Open Debug"}
            </button>
            <span className="status-x" onClick={onClose}>&times;</span>
          </div>
        </div>

        <div className={`status-body ${stageCode || diag ? "with-code" : ""}`}>
          <div className="canvas" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
            <div className="canvas-tools">
              <button className="ct-btn primary" onClick={addNode}>+ Add node</button>
              <button className="ct-btn" onClick={resetCanvas}>Reset</button>
              <span className="ct-hint">drag to move &middot; click to inspect &middot; right-click for AI diagnosis</span>
            </div>

            <div className="graph" ref={wrapRef}>
              <svg className="graph-svg">
                {edges.map((e) => {
                  const b = nodes.find((n) => n.id === e.to);
                  return (
                    <g key={e.id}>
                      <path d={pathFor(e)} fill="none" stroke="var(--line)" strokeWidth="1.5" />
                      {b && <circle cx={b.x} cy={b.y + b.h / 2} r="4.5" fill={e.color} />}
                    </g>
                  );
                })}
              </svg>

              {nodes.map((n) => (
                <div
                  key={n.id}
                  className={`node ${n.root ? "root" : "child"} ${selected === n.id ? "selected" : ""} ${pulse && n.state === "error" ? "pulse" : ""}`}
                  style={{ left: n.x, top: n.y, width: n.w }}
                  onPointerDown={(e) => onPointerDown(e, n)}
                  onContextMenu={(e) => onNodeContextMenu(e, n)}
                >
                  <div className={`node-ico ${n.root ? "violet" : "blue"}`}>{nodeIcon[n.icon]}</div>
                  <div className={n.root ? "" : "child-body"}>
                    <div className="node-eyebrow">{n.eyebrow}</div>
                    <div className="node-title mono">{n.title}</div>
                    <div className="node-meta">{n.meta}</div>
                  </div>
                  {!n.root && (
                    <div className={`end-ico ${n.state === "error" ? "err" : n.state === "ok" ? "ok" : "prog"}`}>
                      {n.state === "ok" ? I.check : n.state === "error" ? I.alert : I.clock}
                    </div>
                  )}
                  {!n.root && <button className="node-del" title="Delete" onClick={() => deleteNode(n.id)}>&times;</button>}
                </div>
              ))}
            </div>

            {sel && sel.state !== "error" && (
              <div className="node-debug">
                <div className="nd-head">
                  <span className={`nd-dot ${sel.state}`} />
                  <span className="nd-title mono">{sel.title}</span>
                  <span className="nd-close" onClick={() => setSelected(null)}>&times;</span>
                </div>
                <div className="nd-row"><span>Stage</span><b>{sel.eyebrow}</b></div>
                <div className="nd-row"><span>State</span><b style={{ textTransform: "capitalize" }}>{sel.state}</b></div>
                <div className="nd-row"><span>Detail</span><b>{sel.meta}</b></div>
                <div className="nd-actions"><button className="btn debug" onClick={() => openDiag(sel)}>AI diagnosis</button><button className="btn">Retry</button></div>
              </div>
            )}

            {codeOpen && f && (
              <div className={`codepanel ${linked ? "linked" : ""}`}>
                <div className="cp-bar">
                  <span className="cp-dot" />
                  <span className="cp-file mono">{f.file ?? "trace.log"}</span>
                  <span className="cp-lang">{f.lang ?? "log"}</span>
                  <span className="cp-stage mono">{f.stage}</span>
                  <span className="cp-x" onClick={() => setCodeOpen(false)}>&times;</span>
                </div>
                <div className="cp-body"><CodeSnippet lines={code} errorLine={f.errorLine} code={f.code} message={f.message} /></div>
                <div className="cp-foot">
                  <span className="cp-foot-hint">Click a failed stage to open + edit its code &rarr;</span>
                  <button className="btn primary cp-retry">Retry from failed stage</button>
                </div>
              </div>
            )}
          </div>

          <div className="sd">
            <div className="sd-title">Stage Duration</div>
            <div className="sd-sub">By pipeline type</div>
            <div className="sd-bars">
              {stageDurationBars.map((b) => (
                <div className="sd-bar-col" key={b.cat}><div className="sd-bar" style={{ height: `${8 + (b.pct / 100) * 130}px` }} /></div>
              ))}
            </div>
            <div className="sd-legend">
              {stageDurationBars.map((b) => (
                <div className="cell" key={b.cat}><div className="sd-pct">{b.pct}%</div><div className="sd-cat">{b.cat}</div></div>
              ))}
            </div>
            <div className="sd-thead"><span>Stage</span><span>Status</span><span>Duration</span></div>
            {stageRows.map((r) => {
              const failed = r.status === "Failed";
              const open = stageCode === r.stage;
              const on = failed && (linked || open);
              return (
                <div
                  key={r.stage}
                  className={`sd-trow ${failed ? "linkable" : ""} ${on ? "hit" : ""} ${open ? "active" : ""}`}
                  role={failed ? "button" : undefined}
                  tabIndex={failed ? 0 : undefined}
                  aria-expanded={failed ? open : undefined}
                  aria-label={failed ? `Stage ${r.stage} failed - open code` : undefined}
                  onMouseEnter={() => { if (failed) setLinked(true); }}
                  onMouseLeave={() => { if (failed) setLinked(false); }}
                  onClick={() => { if (failed) openStageCode(r.stage); }}
                  onKeyDown={(e) => { if (failed && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openStageCode(r.stage); } }}
                >
                  <span className="sd-stage">{r.stage}</span>
                  <span className={`sd-status ${r.status}`}><span className="d" />{r.status}</span>
                  <span className="sd-dur">{r.duration}</span>
                  {failed && <span className={`sd-open ${open ? "open" : ""}`} aria-hidden="true">{I.chevron}</span>}
                </div>
              );
            })}
          </div>

          {stageCode && f && (
            <aside className="stagecode" role="dialog" aria-label={`Code for stage ${stageCode}`}>
              <div className="sc-head">
                <div>
                  <div className="sc-eyebrow"><span className="sc-dot" />Stage {stageCode} &middot; failed</div>
                  <div className="sc-file mono">{f.file ?? "trace.log"}</div>
                  <div className="sc-sub mono">{f.stage}</div>
                </div>
                <button className="sc-x" aria-label="Close" onClick={() => { setStageCode(null); setEditing(false); }}>&times;</button>
              </div>
              <div className="sc-body">
                {editing ? (
                  <div className="sc-editwrap">
                    <textarea className="sc-editor mono" spellCheck={false} aria-label="Edit stage code" value={code.join("\n")} onChange={(e) => setCode(e.target.value.split("\n"))} />
                  </div>
                ) : (
                  <CodeSnippet lines={code} errorLine={f.errorLine} code={f.code} message={f.message} />
                )}
              </div>
              <div className="sc-foot">
                {editing ? (
                  <>
                    <button className="btn primary" onClick={saveCode}>Save changes</button>
                    <button className="btn" onClick={() => { setCode(f.snippet ?? [f.message]); setEditing(false); }}>Cancel</button>
                  </>
                ) : (
                  <>
                    <button className="btn primary" onClick={() => setEditing(true)}>{I.bug} Edit code</button>
                    <button className="btn" onClick={() => { setStageCode(null); setCodeOpen(true); }}>Full debug</button>
                    {saved && <span className="sc-saved">Saved</span>}
                  </>
                )}
              </div>
            </aside>
          )}

          {/* AI diagnosis docked as a column: code + steps together */}
          {diag && (
            <aside className="diagcol" role="dialog" aria-label="AI diagnosis, step by step">
              <div className="dc-head">
                <span className="diag-spark">{I.activity}</span>
                <div className="dc-head-t">
                  <div className="diag-eyebrow">AI diagnosis &middot; step by step</div>
                  <div className="dc-title mono">{diag.title}</div>
                </div>
                <button className="sc-x" aria-label="Close" onClick={() => setDiag(null)}>&times;</button>
              </div>

              {diag.state === "error" && f && (
                <div className="dc-code">
                  <div className="dc-code-bar">
                    <span className="cp-dot" />
                    <span className="cp-file mono">{f.file ?? "trace.log"}</span>
                    <span className="cp-stage mono">{f.stage}</span>
                  </div>
                  <div className="dc-code-body">
                    <CodeSnippet lines={code} errorLine={f.errorLine} code={f.code} message={f.message} />
                  </div>
                </div>
              )}

              <div className="dc-steps">
                <div className="diag-dots" aria-hidden="true">
                  {diagSteps.map((_, i) => <span key={i} className={`diag-dot ${i === step ? "on" : i < step ? "done" : ""}`} />)}
                </div>
                <div className="diag-step">
                  <div className="diag-step-n">Step {step + 1} of {diagSteps.length}</div>
                  <div className="diag-step-title">{diagSteps[step].title}</div>
                  <div className="diag-body">{diagSteps[step].body}</div>
                </div>
                <div className="diag-foot">
                  <button className="btn" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Back</button>
                  {step < diagSteps.length - 1
                    ? <button className="btn primary" onClick={() => setStep((s) => s + 1)}>Next</button>
                    : <button className="btn primary" onClick={() => setDiag(null)}>Done</button>}
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>

      {ctx && (
        <div className="ctx-scrim" onClick={() => setCtx(null)} onContextMenu={(e) => { e.preventDefault(); setCtx(null); }}>
          <div className="ctx-menu" style={{ left: ctx.x, top: ctx.y }} role="menu" onClick={(e) => e.stopPropagation()}>
            <div className="ctx-title mono">{ctx.node.title}</div>
            <button className="ctx-item primary" role="menuitem" onClick={() => openDiag(ctx.node)}><span className="ctx-ico">{I.activity}</span> AI diagnosis (step by step)</button>
            <button className="ctx-item" role="menuitem" onClick={() => { setSelected(ctx.node.id); if (ctx.node.state === "error") setCodeOpen(true); setCtx(null); }}><span className="ctx-ico">{I.panelIco}</span> Inspect node</button>
            {ctx.node.state === "error" && (
              <button className="ctx-item" role="menuitem" onClick={() => { setCodeOpen(true); setCtx(null); }}><span className="ctx-ico">{I.bug}</span> Open code panel</button>
            )}
            <div className="ctx-sep" />
            <button className="ctx-item" role="menuitem" onClick={() => setCtx(null)}><span className="ctx-ico">{I.refresh}</span> Retry stage</button>
            {!ctx.node.root && (
              <button className="ctx-item danger" role="menuitem" onClick={() => { deleteNode(ctx.node.id); setCtx(null); }}><span className="ctx-ico">&times;</span> Delete node</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}