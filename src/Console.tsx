import { useMemo, useState } from "react";
import { pipelines } from "./data";
import { I } from "./icons";

type DiffType = "ctx" | "add" | "del";
interface DiffLine { t: DiffType; text: string; }
interface Ctx { name: string; score: number; }
interface Extra {
  fix: DiffLine[];
  contexts: Ctx[];
  shell: string[];
  question: string;
  answer: { title: string; body: string }[];
}

const EXTRA: Record<string, Extra> = {
  SerdeException: {
    fix: [
      { t: "ctx", text: "fun apply(record: ByteArray): GenericRecord {" },
      { t: "ctx", text: "  val schemaId = readSchemaId(record)          // 512" },
      { t: "del", text: "  val schema = registry.getById(schemaId)      // id not found" },
      { t: "add", text: "  val schema = registry.getById(schemaId)" },
      { t: "add", text: "    ?: registry.register(\"orders.v3-value\", latest)  // self-heal" },
      { t: "ctx", text: "  return deserializer.deserialize(schema, record)" },
      { t: "ctx", text: "}" },
    ],
    contexts: [
      { name: "Deserialize.kt", score: 8.6 },
      { name: "schema-registry", score: 7.4 },
      { name: "topic orders.v3", score: 6.1 },
      { name: "stacktrace.log", score: 5.2 },
    ],
    shell: [
      "$ pipeline status kafka_prod_ingestion",
      "STAGE          STATE    ERRORS",
      "consume        ok       0",
      "deserialize    FAILED   10",
      "$ registry get orders.v3-value",
      "error 40401: subject not found",
    ],
    question: "How do I fix this deserialize failure?",
    answer: [
      { title: "Register the schema", body: "Register schema id 512 for orders.v3, or fall back to the latest compatible schema." },
      { title: "Set compatibility", body: "Set the subject to BACKWARD so older consumers keep reading." },
      { title: "Replay safely", body: "Replay from the last committed offset - no data loss." },
    ],
  },
  OutOfMemoryError: {
    fix: [
      { t: "ctx", text: "def aggregate(df):" },
      { t: "add", text: "    df = df.repartition(64, \"user_id\")   # avoid 4.2GB shuffle" },
      { t: "ctx", text: "    grouped = df.groupBy(\"user_id\")" },
      { t: "ctx", text: "    result = grouped.agg(sum(\"amount\"))" },
      { t: "del", text: "    return result.coalesce(1)            # forces one partition" },
      { t: "add", text: "    return result                        # keep partitions" },
    ],
    contexts: [
      { name: "aggregate.py", score: 8.2 },
      { name: "executor-metrics", score: 7.0 },
      { name: "shuffle-plan", score: 6.3 },
    ],
    shell: [
      "$ pipeline status daily_batch_transform",
      "executor 7   heap 3.9/4.0 GB   SPILLING",
      "$ spark conf | grep memory",
      "spark.executor.memory = 4g",
    ],
    question: "Why does this run out of memory?",
    answer: [
      { title: "Repartition upstream", body: "Repartition to 64 by user_id to shrink each task below the heap limit." },
      { title: "Raise executor memory", body: "Bump spark.executor.memory or enable spill-to-disk for the aggregate." },
      { title: "Retry the stage", body: "Retry from the aggregate stage once repartitioned." },
    ],
  },
  TimeoutError: {
    fix: [
      { t: "ctx", text: "fun write(rows: List<Row>) {" },
      { t: "del", text: "  val conn = pool.acquire(timeout = 30_000)   // times out" },
      { t: "add", text: "  val conn = retry(3, backoff = exponential()) {" },
      { t: "add", text: "    pool.acquire(timeout = 30_000)" },
      { t: "add", text: "  }" },
      { t: "ctx", text: "  conn.use { it.batchInsert(rows) }" },
      { t: "ctx", text: "}" },
    ],
    contexts: [
      { name: "Load.kt", score: 8.4 },
      { name: "warehouse-pool", score: 7.1 },
      { name: "connection-metrics", score: 5.9 },
    ],
    shell: [
      "$ warehouse-primary conn stats",
      "used 98/100   waiting 12   timeout 30s",
      "$ pipeline status analytics_etl_job",
      "load           FAILED   4",
    ],
    question: "Is it safe to retry this load?",
    answer: [
      { title: "Add backoff", body: "Wrap acquire in a retry with exponential backoff - the failure is transient." },
      { title: "Raise the pool", body: "Increase the connection-pool ceiling so writers stop starving." },
      { title: "Stagger the schedule", body: "Move this job off the peak warehouse write window." },
    ],
  },
};

export default function Console() {
  const cases = useMemo(
    () => pipelines.filter((p) => p.failure).map((p) => ({ p, f: p.failure!, ...EXTRA[p.failure!.code] })),
    []
  );
  const [active, setActive] = useState(0);
  const [applied, setApplied] = useState(false);
  const [showCtx, setShowCtx] = useState(true);
  const c = cases[active];

  function pick(i: number) { setActive(i); setApplied(false); }

  return (
    <div className="console">
      {/* command center bar */}
      <div className="con-top">
        <div className="con-top-l">
          <span className="con-logo">{I.layers}</span>
          <span className="con-proj mono">pipeline-diagnosis</span>
          <span className="con-chip">{c.p.run}</span>
        </div>
        <div className="con-cmd-bar">
          {I.search}
          <input placeholder="Search or type a command..." readOnly />
          <span className="con-kbd">Cmd K</span>
        </div>
        <div className="con-top-r">
          <button className="con-run">{I.play} Run diagnosis</button>
          <button className="con-deploy">Apply fix</button>
          <span className="con-ava">{I.activity}</span>
        </div>
      </div>

      {/* 4-zone workspace */}
      <div className="con-grid">
        {/* 1. Entry points - explorer */}
        <section className="con-col con-explorer" aria-label="Entry points">
          <div className="con-panelhead">Failing files</div>
          <div className="con-search">{I.search}<input placeholder="Search files" /></div>
          <div className="con-files">
            <div className="con-group">Open failures</div>
            {cases.map((cc, i) => (
              <button key={cc.p.id} className={`con-file ${i === active ? "on" : ""}`} onClick={() => pick(i)}>
                <span className="con-file-ico">{I.code}</span>
                <span className="con-file-name mono">{cc.f.file}</span>
                <span className="con-file-err">{cc.f.occurrences}</span>
              </button>
            ))}
            <div className="con-group">Config</div>
            <div className="con-file muted"><span className="con-file-ico">{I.panelIco}</span><span className="con-file-name mono">pipeline.yaml</span></div>
            <div className="con-file muted"><span className="con-file-ico">{I.db}</span><span className="con-file-name mono">schema-registry.json</span></div>
          </div>
        </section>

        {/* 2. Input - command center / shell */}
        <section className="con-col" aria-label="Input">
          <div className="con-tabs"><span className="con-tab on">{I.terminal} Shell</span></div>
          <div className="con-shell">
            <div className="con-shell-out mono">
              {c.shell.map((line, i) => (
                <div key={i} className={`con-shline ${line.includes("FAILED") || line.includes("error") ? "err" : line.startsWith("$") ? "cmd" : ""}`}>{line}</div>
              ))}
              <div className="con-shline prompt">~/pipelines$ <span className="con-caret" /></div>
            </div>
            <div className="con-cmd">
              <input placeholder={`diagnose --stage ${c.f.stage.split(" ")[0]}`} />
              <div className="con-cmd-foot">
                <span className="con-cmd-a">{I.bolt} Generate</span>
                <span className="con-cmd-a">{I.info} Eng knowledge</span>
                <button className="con-send">{I.chevron}</button>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Output - AI diagnosis + contexts */}
        <section className="con-col" aria-label="Output">
          <div className="con-tabs"><span className="con-tab on">{I.activity} Diagnosis</span></div>
          <div className="con-out">
            <div className="con-q">{c.question}</div>
            <div className="con-a">
              <div className="con-a-head"><span className="con-a-ico">{I.activity}</span> AI diagnosis &middot; <span className="mono">{c.f.stage}</span></div>
              <ol className="con-steps">
                {c.answer.map((s, i) => (
                  <li key={i}><b>{s.title}.</b> {s.body}</li>
                ))}
              </ol>
              <button className="con-ctx-toggle" onClick={() => setShowCtx((v) => !v)}>
                {showCtx ? "Hide" : "Show"} contexts used
              </button>
            </div>
            {showCtx && (
              <div className="con-ctx">
                <div className="con-ctx-head"><span>Contexts used</span><span>Relevance</span></div>
                {c.contexts.map((x) => (
                  <div className="con-ctx-row" key={x.name}>
                    <span className="con-ctx-name mono">{x.name}</span>
                    <span className="con-ctx-bar"><span style={{ width: `${(x.score / 10) * 100}%` }} /></span>
                    <span className="con-ctx-score">{x.score.toFixed(1)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 4. Follow up - coding panel with diff + accept/reject */}
        <section className="con-col con-followcol" aria-label="Follow up">
          <div className="con-tabs"><span className="con-tab on">{I.code} <span className="mono">{c.f.file}</span></span><span className="con-tab-lang">{c.f.lang}</span></div>
          <div className="con-code">
            <div className="con-diff mono">
              {c.fix.map((d, i) => (
                <div key={i} className={`con-dl ${applied && d.t === "del" ? "hidden" : ""} ${d.t}`}>
                  <span className="con-dl-sign">{d.t === "add" ? "+" : d.t === "del" ? "-" : ""}</span>
                  <span className="con-dl-text">{d.text}</span>
                </div>
              ))}
            </div>
            <div className="con-codenote">
              {applied
                ? <span className="con-applied">{I.check} Fix applied to {c.f.file}</span>
                : <span>AI proposes a fix for <span className="mono">{c.f.code}</span> - review the diff.</span>}
            </div>
          </div>
          <div className="con-follow">
            <div className="con-follow-in">
              {I.bolt}
              <input placeholder="Describe a change to this fix..." />
            </div>
            <div className="con-follow-actions">
              <button className="con-fbtn">{I.refresh} Re-run</button>
              <button className="con-fbtn reject" onClick={() => setApplied(false)}>Reject</button>
              <button className="con-fbtn accept" onClick={() => setApplied(true)}>Accept &crarr;</button>
            </div>
          </div>
        </section>
      </div>

      {/* pillars */}
      <div className="con-foot">
        <div className="con-pillar"><b>1. Entry points</b><span>Consistency &amp; predictability</span></div>
        <div className="con-pillar"><b>2. Input</b><span>Ease of use &amp; granular control</span></div>
        <div className="con-pillar"><b>3. Output</b><span>Transparency &amp; clarity</span></div>
        <div className="con-pillar arrow"><b>4. Follow up</b><span>Readability &amp; actionable steps</span></div>
      </div>
    </div>
  );
}