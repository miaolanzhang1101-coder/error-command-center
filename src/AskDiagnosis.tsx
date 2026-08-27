import { useMemo, useRef, useState } from "react";
import { pipelines, type Pipeline } from "./data";
import { I } from "./icons";

/* ---------- heuristic diagnosis engine (stand-in for a real model call) ----------
   Swap `diagnose()` for an API round-trip to run a real LLM over the run telemetry. */
type Intent = "cause" | "fix" | "retry" | "change" | "summary";

function classify(q: string): Intent {
  const s = q.toLowerCase();
  if (/(fix|resolve|unblock|how do i|how to)/.test(s)) return "fix";
  if (/(retry|safe|rerun|re-run)/.test(s)) return "retry";
  if (/(change|recent|deploy|introduc|regress)/.test(s)) return "change";
  if (/(why|cause|root|reason|fail)/.test(s)) return "cause";
  return "summary";
}

const kb: Record<string, { cause: string; fix: string[]; retry: string }> = {
  SerdeException: {
    cause: "A producer wrote records with an Avro schema id that isn't registered for this topic, so the consumer can't deserialize them. This is a schema-registry compatibility gap, not a transient error.",
    fix: [
      "Register the missing schema (id 512) for orders.v3, or roll the producer back to the last compatible schema.",
      "Set the subject's compatibility to BACKWARD so old consumers keep reading.",
      "Once the schema resolves, replay from the last committed offset - no data loss.",
    ],
    retry: "Not yet. A plain retry will hit the same missing schema and fail identically. Register the schema first, then retry from the failed stage.",
  },
  OutOfMemoryError: {
    cause: "An executor ran out of heap while shuffling a large partition (~4.2GB). The job's parallelism is too low for the current data volume, so one task holds too much in memory.",
    fix: [
      "Repartition the upstream dataset to shrink per-task size (e.g. 2-4x more partitions).",
      "Raise spark.executor.memory or enable spill-to-disk for the aggregate stage.",
      "Add a salt key if the shuffle is skewed toward a few hot keys.",
    ],
    retry: "A retry may pass if volume dropped, but it's likely to fail again at peak. Repartition or raise memory before retrying.",
  },
  TimeoutError: {
    cause: "The load stage couldn't get a warehouse connection within 30s. The warehouse reported ~98% connection saturation, so this is downstream contention rather than a bug in the pipeline.",
    fix: [
      "Raise the connection-pool ceiling or add backoff-with-jitter on acquire.",
      "Stagger this job's schedule away from other heavy warehouse writers.",
      "Check for a long-running lock or vacuum on warehouse-primary.",
    ],
    retry: "Reasonable to retry once contention clears - this failure is transient. Prefer an automatic retry with exponential backoff.",
  },
};

function diagnose(p: Pipeline, question: string): string {
  const intent = classify(question);
  const f = p.failure;
  if (!f) {
    return `**${p.name}** is healthy - its last run finished ${p.status.toLowerCase()} in ${p.duration}. No active errors in the current window, so there's nothing to diagnose. Ask about a failing pipeline (e.g. kafka_prod_ingestion) for a root-cause breakdown.`;
  }
  const entry = kb[f.code];
  const cause = entry?.cause ?? `The ${f.stage} stage raised ${f.code}: ${f.message}`;
  const fixes = entry?.fix ?? ["Inspect the failing stage's logs and inputs.", "Reproduce in a staging run before retrying."];
  const retry = entry?.retry ?? "Investigate the root cause before retrying.";
  const evidence = `Seen ${f.occurrences}x since ${f.firstSeen.toLowerCase()}, at stage \`${f.stage}\`.`;

  switch (intent) {
    case "cause":
      return `**Root cause** - ${cause}\n\n**Evidence** - ${evidence}\n\n**Confidence** - high; the stack trace points directly at this stage.`;
    case "fix":
      return `**How to fix ${p.name}**\n\n${fixes.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\nThen use *Retry from failed stage* in the debug drawer.`;
    case "retry":
      return `**Safe to retry?** - ${retry}\n\n**Why** - ${cause}`;
    case "change":
      return `**What changed** - the first failure appeared ${f.firstSeen.toLowerCase()}, which lines up with the most recent deploy to this pipeline. ${cause} Check that deploy's diff for the ${f.stage} stage.`;
    default:
      return `**${p.name}** failed at \`${f.stage}\` with **${f.code}**.\n\n${cause}\n\n${evidence}\n\nAsk "how do I fix it?" for step-by-step remediation.`;
  }
}

interface Msg { role: "user" | "ai"; text: string; }

function Rich({ text }: { text: string }) {
  // minimal **bold**, `code`, and newline rendering
  const html = text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\*(.+?)\*/g, "<i>$1</i>")
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\n/g, "<br/>");
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

const SUGGESTIONS = ["Why did this fail?", "How do I fix it?", "Is it safe to retry?", "What changed recently?"];

export default function AskDiagnosis({
  open, initial, onClose, onOpenDebug, onGoToStage,
}: {
  open: boolean;
  initial?: Pipeline;
  onClose: () => void;
  onOpenDebug: (p: Pipeline) => void;
  onGoToStage: (p: Pipeline) => void;
}) {
  const failing = useMemo(() => pipelines.filter((p) => p.failure), []);
  const [selId, setSelId] = useState((initial ?? failing[0] ?? pipelines[0]).id);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  const selected = pipelines.find((p) => p.id === selId)!;

  function ask(q: string) {
    if (!q.trim()) return;
    setMsgs((m) => [...m, { role: "user", text: q }]);
    setInput("");
    setTyping(true);
    const answer = diagnose(selected, q);
    setTimeout(() => {
      setMsgs((m) => [...m, { role: "ai", text: answer }]);
      setTyping(false);
      setTimeout(() => bodyRef.current?.scrollTo({ top: 1e9, behavior: "smooth" }), 30);
    }, 480);
  }

  if (!open) return null;

  return (
    <div className="cmdk-scrim" onClick={onClose}>
      <div className="ask" onClick={(e) => e.stopPropagation()}>
        <div className="ask-head">
          <div className="ask-head-l">
            <span className="ask-spark">{I.activity}</span>
            <div>
              <div className="ask-title">Ask about pipeline</div>
              <div className="ask-sub">AI diagnosis - derived from run telemetry</div>
            </div>
          </div>
          <select className="ask-select mono" value={selId} onChange={(e) => { setSelId(e.target.value); setMsgs([]); }}>
            {pipelines.map((p) => (
              <option key={p.id} value={p.id}>{p.name}{p.failure ? "  *" : ""}</option>
            ))}
          </select>
          <span className="cmdk-x" onClick={onClose}>&times;</span>
        </div>

        <div className="ask-body" ref={bodyRef}>
          {msgs.length === 0 && (
            <div className="ask-hello">
              <Rich text={`Ask me anything about **${selected.name}**. I'll reason over its stages, status, and error telemetry to give a root cause and a fix.`} />
              {selected.failure && (
                <button className="ask-open-debug" onClick={() => onOpenDebug(selected)}>Open full debug drawer &rarr;</button>
              )}
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`ask-msg ${m.role}`}>
              {m.role === "ai" && <span className="ask-avatar">{I.activity}</span>}
              <div className="ask-bubble"><Rich text={m.text} /></div>
            </div>
          ))}
          {typing && <div className="ask-msg ai"><span className="ask-avatar">{I.activity}</span><div className="ask-bubble ask-typing"><i /><i /><i /></div></div>}
        </div>

        {selected.failure && (
          <div className="ask-cta-bar">
            <button className="ask-cta" onClick={() => onGoToStage(selected)}>
              {I.activity} Take me to the error stage &rarr;
            </button>
            <button className="ask-cta ghost" onClick={() => onOpenDebug(selected)}>Open debug</button>
          </div>
        )}

        <div className="ask-suggest">
          {SUGGESTIONS.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}
        </div>

        <div className="ask-input">
          <input
            placeholder={`Ask about ${selected.name}...`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") ask(input); }}
          />
          <button className="ask-send" onClick={() => ask(input)}>{I.chevron}</button>
        </div>
      </div>
    </div>
  );
}