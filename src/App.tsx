import { useEffect, useState } from "react";
import { pipelines, isMine, type Pipeline } from "./data";
import { I } from "./icons";
import CommandPalette, { type Tab } from "./CommandPalette";
import Summary, { type Scope } from "./Summary";
import PipelineStatus from "./PipelineStatus";
import CreateChecklist from "./CreateChecklist";
import AskDiagnosis from "./AskDiagnosis";
import Observability from "./Observability";
import Console from "./Console";

type View = "summary" | "status" | "observe" | "console";

const firstFailed = pipelines.find((p) => p.status === "Failed")!;

export default function App() {
  const [view, setView] = useState<View>("summary");
  const [tab, setTab] = useState<Tab>("All");
  const [scope, setScope] = useState<Scope>("team");
  const [query, setQuery] = useState("");
  const [statusPipeline, setStatusPipeline] = useState<Pipeline>(firstFailed);
  const [debugPipeline, setDebugPipeline] = useState<Pipeline | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [askPipeline, setAskPipeline] = useState<Pipeline>(firstFailed);
  const [extra, setExtra] = useState<Pipeline[]>([]);
  const [focusError, setFocusError] = useState(false);
  const [pendingPipeline, setPendingPipeline] = useState<Pipeline | null>(null);

  // Cmd-K / Ctrl-K toggles the command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function openPipeline(p: Pipeline) { setFocusError(false); setStatusPipeline(p); setView("status"); }
  function requestOpen(p: Pipeline) {
    // Team (admin) view + someone else's pipeline -> confirm before entering
    if (scope === "team" && !isMine(p)) setPendingPipeline(p);
    else openPipeline(p);
  }
  function goToErrorStage(p: Pipeline) { setAskOpen(false); setFocusError(true); setStatusPipeline(p); setView("status"); }

  return (
    <div className="app">
      <nav className="rail">
        <div className="rail-btn" title="Command palette (Cmd-K)" onClick={() => setPaletteOpen(true)}>{I.search}</div>
        <div className={`rail-btn ${view === "summary" ? "active" : ""}`} title="Pipeline Summary" onClick={() => setView("summary")}>{I.grid}</div>
        <div className={`rail-btn ${view === "status" ? "active" : ""}`} title="Pipeline Status" onClick={() => setView("status")}>{I.activity}</div>
        <div className={`rail-btn ${view === "observe" ? "active" : ""}`} title="Observability" onClick={() => setView("observe")}>{I.gauge}</div>
        <div className={`rail-btn ${view === "console" ? "active" : ""}`} title="Diagnosis Console" onClick={() => setView("console")}>{I.terminal}</div>
        <div className="rail-spacer" />
        <div className="rail-btn" title="Alerts">{I.bell}</div>
      </nav>

      <div className="main">
        {view === "summary" && (
          <header className="topbar">
            <div className="crumbs">
              <span className="crumb-link" onClick={() => setView("summary")}>Workspace</span>
              <span className="crumb-sep">/</span>
              <span className="crumb-strong">Pipeline Summary</span>
              <span className="badge-fail"><span className="dot" />8 active failures</span>
            </div>

            {/* Individual vs Team switch - lives at the dashboard top */}
            <div className="scope topbar-scope" title="Operators see their own runs; admins see the whole team">
              <button className={`scope-btn ${scope === "mine" ? "on" : ""}`} onClick={() => setScope("mine")}>
                Individual <span className="scope-role">Operator</span>
              </button>
              <button className={`scope-btn ${scope === "team" ? "on" : ""}`} onClick={() => setScope("team")}>
                Team <span className="scope-role">Admin</span>
              </button>
            </div>

            <div className="search as-button" onClick={() => setPaletteOpen(true)}>
              {I.search}
              <input placeholder="Search pipelines..." readOnly />
              <span className="search-kbd">Cmd K</span>
            </div>
            <div className="top-right">
              <span className="synced">Synced 2s ago</span>
              <span className="icon-btn">{I.refresh}</span>
              <span className="icon-btn">{I.bell}</span>
              <span className="icon-btn">{I.panels}</span>
            </div>
          </header>
        )}

        <div className="view">
          {view === "summary" && (
            <Summary
              tab={tab} setTab={setTab} query={query}
              scope={scope} extra={extra}
              onOpenStatus={requestOpen}
              onDebug={(p) => setDebugPipeline(p)}
            />
          )}
          {view === "status" && (
            <PipelineStatus
              pipeline={statusPipeline}
              focusError={focusError}
              onClose={() => setView("summary")}
              onDebug={() => setDebugPipeline(statusPipeline)}
            />
          )}
          {view === "observe" && <Observability />}
          {view === "console" && <Console />}
        </div>
      </div>

      <CommandPalette
        open={paletteOpen}
        extra={extra}
        onClose={() => setPaletteOpen(false)}
        onOpenPipeline={openPipeline}
        onFilterSummary={(t) => { setTab(t); setView("summary"); setQuery(""); }}
        onDebug={(p) => setDebugPipeline(p)}
        onCreate={() => setCreateOpen(true)}
        onAsk={() => { setAskPipeline(firstFailed); setAskOpen(true); }}
      />

      <CreateChecklist
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={(p) => { setExtra((prev) => [p, ...prev]); setScope("mine"); setTab("All"); setView("summary"); }}
      />

      <AskDiagnosis
        open={askOpen}
        initial={askPipeline}
        onClose={() => setAskOpen(false)}
        onOpenDebug={(p) => { setAskOpen(false); setDebugPipeline(p); }}
        onGoToStage={goToErrorStage}
      />

      {debugPipeline?.failure && (
        <DebugDrawer pipeline={debugPipeline} onClose={() => setDebugPipeline(null)} />
      )}

      {pendingPipeline && (
        <OwnershipGate
          pipeline={pendingPipeline}
          onCancel={() => setPendingPipeline(null)}
          onContinue={() => { const p = pendingPipeline; setPendingPipeline(null); openPipeline(p); }}
        />
      )}
    </div>
  );
}

function OwnershipGate({ pipeline, onCancel, onContinue }: { pipeline: Pipeline; onCancel: () => void; onContinue: () => void; }) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="cmdk-scrim" onClick={onCancel}>
      <div className="gate" role="dialog" aria-modal="true" aria-labelledby="gate-title" onClick={(e) => e.stopPropagation()}>
        <div className="gate-head">
          <span className="gate-ico">{I.shield}</span>
          <div>
            <div className="gate-eyebrow">Cross-owner access</div>
            <div className="gate-title" id="gate-title">Open @{pipeline.owner}'s pipeline?</div>
          </div>
          <button className="cmdk-x" aria-label="Close" onClick={onCancel}>&times;</button>
        </div>
        <div className="gate-body">
          <p className="gate-lead">
            You're in <b>Team (admin)</b> view. <span className="mono">{pipeline.name}</span> is owned by
            {" "}<b>@{pipeline.owner}</b>, not you. You can open it, but the action is recorded to the audit trail.
          </p>
          <div className="gate-info">
            <div><span>Resource</span><b className="mono">{pipeline.name}</b></div>
            <div><span>Owner</span><b>@{pipeline.owner}</b></div>
            <div><span>Your role</span><b>Admin</b></div>
            <div><span>Access</span><b>Read / operate</b></div>
          </div>
          <label className="gate-reason">
            <span>Reason for access <em>(optional, attached to the audit log)</em></span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. on-call triage for incident INC-4821" />
          </label>
        </div>
        <div className="gate-foot">
          <span className="gate-note">{I.info} Logged as {pipeline.owner === "you" ? "self" : "cross-owner"} access</span>
          <div className="gate-actions">
            <button className="btn" onClick={onCancel}>Cancel</button>
            <button className="btn primary" onClick={onContinue}>Continue to pipeline</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DebugDrawer({ pipeline, onClose }: { pipeline: Pipeline; onClose: () => void }) {
  const f = pipeline.failure!;
  const [linked, setLinked] = useState(true); // failed stage + code highlighted together
  const causeIdx = f.trace.findIndex((l) => l.startsWith("caused by"));

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer">
        <div className="drawer-head">
          <div className="drawer-eyebrow">Error discovery &middot; {pipeline.run}</div>
          <div className="drawer-title">
            <span className="mono">{pipeline.name}</span>
            <span className="drawer-x" onClick={onClose}>&times;</span>
          </div>
        </div>
        <div className="drawer-body">
          <div className="err-line">
            {I.warn}
            <span className="err-code mono">{f.code}</span>
            <span
              className={`err-stage ${linked ? "linked" : ""}`}
              onMouseEnter={() => setLinked(true)}
              onMouseLeave={() => setLinked(false)}
            >
              {f.stage}
            </span>
          </div>
          <p className="err-msg">{f.message}</p>

          <div className="trace-label">Stack trace</div>
          <div className={`term ${linked ? "linked" : ""}`}>
            <div className="term-bar">
              <span className="term-dot r" /><span className="term-dot y" /><span className="term-dot g" />
              <span className="term-title mono">stacktrace &mdash; {pipeline.name}.log</span>
            </div>
            <div className="term-body mono">
              {f.trace.map((line, i) => {
                const isCause = line.startsWith("caused by");
                const isHint = line.startsWith("hint");
                return (
                  <div
                    key={i}
                    className={`term-line ${isCause ? "cause" : ""} ${isHint ? "hint" : ""} ${isCause && linked ? "hit" : ""}`}
                    onMouseEnter={() => { if (isCause) setLinked(true); }}
                    onMouseLeave={() => { if (isCause) setLinked(false); }}
                  >
                    <span className="ln">{i + 1}</span>
                    <span className="lc">{isCause && <span className="sr-only">Error: </span>}{line}</span>
                    {i === causeIdx && <span className="lc-tag"><span aria-hidden="true">{I.alert}</span> failed stage</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="kv" style={{ marginTop: 16 }}>
            <div><div className="k">Occurrences</div><div className="v">{f.occurrences}</div></div>
            <div><div className="k">First seen</div><div className="v">{f.firstSeen}</div></div>
            <div><div className="k">Duration</div><div className="v">{pipeline.duration}</div></div>
            <div><div className="k">Kind</div><div className="v" style={{ textTransform: "capitalize" }}>{pipeline.kind}</div></div>
          </div>
        </div>
        <div className="drawer-actions">
          <button className="btn primary">Retry from failed stage</button>
          <button className="btn" onClick={onClose}>Dismiss</button>
        </div>
      </aside>
    </>
  );
}