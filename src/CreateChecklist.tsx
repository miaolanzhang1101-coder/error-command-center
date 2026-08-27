import { useEffect, useMemo, useRef, useState } from "react";
import type { Pipeline, Status } from "./data";
import { I } from "./icons";

const TYPES = ["streaming", "batch", "etl", "migration"];
const CONNECTORS = ["Kafka", "Amazon S3", "Postgres", "Kinesis", "HTTP API"];
const FORMATS = ["Avro", "JSON", "Parquet", "CSV"];
const DESTINATIONS = ["Snowflake", "BigQuery", "Amazon S3", "Postgres", "Redshift"];
const WRITE_MODES = ["Append", "Upsert", "Overwrite"];
const TRIGGERS = ["Schedule", "Event-driven", "Manual"];
const ENVS = ["dev", "staging", "prod"];
const MEMORY = ["2 GB", "4 GB", "8 GB", "16 GB"];

const sourceLabel: Record<string, string> = {
  "Kafka": "Topic", "Amazon S3": "Bucket path", "Postgres": "Source table",
  "Kinesis": "Stream name", "HTTP API": "Endpoint URL",
};

const AI_EXAMPLES = [
  "Stream Kafka orders into Snowflake every 5 minutes",
  "Nightly batch from S3 parquet into BigQuery",
  "Migrate Postgres users table to Redshift",
];

export default function CreateChecklist({
  open, onClose, onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (p: Pipeline) => void;
}) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [connector, setConnector] = useState("");
  const [sourceCfg, setSourceCfg] = useState("");
  const [format, setFormat] = useState("Avro");
  const [destination, setDestination] = useState("");
  const [writeMode, setWriteMode] = useState("Append");
  const [trigger, setTrigger] = useState("Schedule");
  const [cron, setCron] = useState("*/5 * * * *");
  const [env, setEnv] = useState("staging");
  const [executors, setExecutors] = useState("4");
  const [memory, setMemory] = useState("4 GB");
  const [retries, setRetries] = useState("3");
  const [alertEmail, setAlertEmail] = useState("");
  const [owner, setOwner] = useState("you");

  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [aiFilled, setAiFilled] = useState<Set<string>>(new Set());
  const promptRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => promptRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const required = { name: !!name.trim(), type: !!type, connector: !!connector, destination: !!destination };
  const ready = Object.values(required).every(Boolean);

  function aiFill(text: string) {
    const s = text.toLowerCase();
    setGenerating(true);
    const filled = new Set<string>();
    const set = (k: string, fn: () => void, cond: boolean) => { if (cond) { fn(); filled.add(k); } };

    setTimeout(() => {
      const guessName =
        s.includes("order") ? "orders_ingestion" :
        s.includes("user") ? "user_events" :
        s.includes("migrat") ? "migration_job" : "new_pipeline";
      set("name", () => setName(guessName), true);
      set("desc", () => setDesc(text.trim()), true);

      set("type", () => setType("streaming"), /stream|kafka|kinesis|real-?time/.test(s));
      set("type", () => setType("batch"), /batch|nightly|daily|hourly/.test(s));
      set("type", () => setType("migration"), /migrat/.test(s));
      set("type", () => setType("etl"), /etl|transform/.test(s) && !type);

      set("connector", () => setConnector("Kafka"), s.includes("kafka"));
      set("connector", () => setConnector("Amazon S3"), s.includes("s3"));
      set("connector", () => setConnector("Postgres"), s.includes("postgres"));
      set("connector", () => setConnector("Kinesis"), s.includes("kinesis"));

      set("format", () => setFormat("Parquet"), s.includes("parquet"));
      set("format", () => setFormat("JSON"), s.includes("json"));
      set("format", () => setFormat("CSV"), s.includes("csv"));

      set("destination", () => setDestination("Snowflake"), s.includes("snowflake"));
      set("destination", () => setDestination("BigQuery"), s.includes("bigquery"));
      set("destination", () => setDestination("Redshift"), s.includes("redshift"));
      set("destination", () => setDestination("Amazon S3"), /into s3|to s3/.test(s));

      set("trigger", () => setTrigger("Schedule"), /every|nightly|daily|hourly|minute/.test(s));
      set("trigger", () => setTrigger("Event-driven"), /event|real-?time|stream/.test(s));
      if (/every 5/.test(s) || /minute/.test(s)) { setCron("*/5 * * * *"); filled.add("cron"); }
      else if (/nightly|daily/.test(s)) { setCron("0 2 * * *"); filled.add("cron"); }
      else if (/hourly/.test(s)) { setCron("0 * * * *"); filled.add("cron"); }

      setAiFilled(filled);
      setGenerating(false);
    }, 620);
  }

  function create() {
    const status: Status = "Pending";
    const p: Pipeline = {
      id: String(4900 + Math.floor(Math.random() * 90)),
      name: (name.trim() || "new_pipeline").toLowerCase().replace(/\s+/g, "_"),
      run: "#" + (4900 + Math.floor(Math.random() * 90)),
      kind: type ?? "batch",
      status,
      duration: "-",
      updated: "Just now",
      stages: ["ok", "ok", "skipped", "skipped"],
      owner: "you",
    };
    onCreate(p);
    onClose();
  }

  const aiCls = (k: string) => `field ${aiFilled.has(k) ? "ai" : ""}`;

  const missing = useMemo(
    () => Object.entries(required).filter(([, v]) => !v).map(([k]) => k),
    [required]
  );

  if (!open) return null;

  return (
    <div className="cmdk-scrim" onClick={onClose}>
      <div className="cform" role="dialog" aria-modal="true" aria-labelledby="cform-title" onClick={(e) => e.stopPropagation()}>
        <div className="cform-head">
          <div>
            <div className="cform-eyebrow">New pipeline</div>
            <h2 className="cform-title" id="cform-title">Create a data pipeline</h2>
          </div>
          <button className="cmdk-x" aria-label="Close" onClick={onClose}>&times;</button>
        </div>

        <div className="cform-body">
          {/* AI assist */}
          <div className="ai-panel">
            <div className="ai-head">
              <span className="ai-spark" aria-hidden="true">{I.activity}</span>
              <div>
                <div className="ai-title">Describe it, and AI fills the form</div>
                <div className="ai-sub">Plain English - you can edit everything after.</div>
              </div>
            </div>
            <textarea
              ref={promptRef}
              className="ai-input mono"
              rows={2}
              aria-label="Describe your pipeline"
              placeholder="e.g. Stream Kafka orders into Snowflake every 5 minutes"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <div className="ai-row">
              <button className="ai-generate" disabled={!prompt.trim() || generating} onClick={() => aiFill(prompt)}>
                {generating ? "Generating..." : <>{I.activity} Generate with AI</>}
              </button>
              <div className="ai-examples">
                {AI_EXAMPLES.map((ex) => (
                  <button key={ex} className="ai-chip" onClick={() => { setPrompt(ex); aiFill(ex); }}>{ex}</button>
                ))}
              </div>
            </div>
          </div>

          {/* Basics */}
          <section className="form-section">
            <div className="form-section-title">Basics</div>
            <div className="form-grid">
              <div className={aiCls("name")}>
                <label className="field-label" htmlFor="f-name">Pipeline name <span className="req">*</span></label>
                <input id="f-name" className="field-input mono" placeholder="orders_ingestion" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" id="f-type-label">Workload type <span className="req">*</span></label>
                <div className="seg" role="group" aria-labelledby="f-type-label">
                  {TYPES.map((t) => (
                    <button key={t} className={`seg-btn ${type === t ? "on" : ""}`} aria-pressed={type === t} onClick={() => setType(t)}>{t}</button>
                  ))}
                </div>
              </div>
              <div className={`${aiCls("desc")} field-full`}>
                <label className="field-label" htmlFor="f-desc">Description</label>
                <input id="f-desc" className="field-input" placeholder="What does this pipeline do?" value={desc} onChange={(e) => setDesc(e.target.value)} />
              </div>
            </div>
          </section>

          {/* Source */}
          <section className="form-section">
            <div className="form-section-title">Source &amp; format</div>
            <div className="form-grid">
              <div className={aiCls("connector")}>
                <label className="field-label" htmlFor="f-conn">Connector <span className="req">*</span></label>
                <select id="f-conn" className="field-select" value={connector} onChange={(e) => setConnector(e.target.value)}>
                  <option value="">Select a source...</option>
                  {CONNECTORS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="f-srccfg">{connector ? sourceLabel[connector] : "Source config"}</label>
                <input id="f-srccfg" className="field-input mono" placeholder={connector === "Amazon S3" ? "s3://bucket/prefix" : "orders.v3"} value={sourceCfg} onChange={(e) => setSourceCfg(e.target.value)} disabled={!connector} />
              </div>
              <div className={aiCls("format")}>
                <label className="field-label" htmlFor="f-fmt">Data format</label>
                <select id="f-fmt" className="field-select" value={format} onChange={(e) => setFormat(e.target.value)}>
                  {FORMATS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
          </section>

          {/* Destination */}
          <section className="form-section">
            <div className="form-section-title">Destination &amp; write</div>
            <div className="form-grid">
              <div className={aiCls("destination")}>
                <label className="field-label" htmlFor="f-dest">Destination <span className="req">*</span></label>
                <select id="f-dest" className="field-select" value={destination} onChange={(e) => setDestination(e.target.value)}>
                  <option value="">Select a destination...</option>
                  {DESTINATIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="field-label" id="f-write-label">Write mode</label>
                <div className="seg" role="group" aria-labelledby="f-write-label">
                  {WRITE_MODES.map((w) => (
                    <button key={w} className={`seg-btn ${writeMode === w ? "on" : ""}`} aria-pressed={writeMode === w} onClick={() => setWriteMode(w)}>{w}</button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Schedule */}
          <section className="form-section">
            <div className="form-section-title">Trigger</div>
            <div className="form-grid">
              <div className={aiCls("trigger")}>
                <label className="field-label" id="f-trig-label">How it runs</label>
                <div className="seg" role="group" aria-labelledby="f-trig-label">
                  {TRIGGERS.map((t) => (
                    <button key={t} className={`seg-btn ${trigger === t ? "on" : ""}`} aria-pressed={trigger === t} onClick={() => setTrigger(t)}>{t}</button>
                  ))}
                </div>
              </div>
              <div className={aiCls("cron")}>
                <label className="field-label" htmlFor="f-cron">{trigger === "Schedule" ? "Cron expression" : "Schedule (disabled)"}</label>
                <input id="f-cron" className="field-input mono" value={cron} onChange={(e) => setCron(e.target.value)} disabled={trigger !== "Schedule"} />
              </div>
            </div>
          </section>

          {/* Compute */}
          <section className="form-section">
            <div className="form-section-title">Compute &amp; reliability</div>
            <div className="form-grid">
              <div className="field">
                <label className="field-label" id="f-env-label">Environment</label>
                <div className="seg" role="group" aria-labelledby="f-env-label">
                  {ENVS.map((e) => (
                    <button key={e} className={`seg-btn ${env === e ? "on" : ""}`} aria-pressed={env === e} onClick={() => setEnv(e)}>{e}</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="f-exec">Executors</label>
                <input id="f-exec" className="field-input" type="number" min={1} value={executors} onChange={(e) => setExecutors(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="f-mem">Memory / executor</label>
                <select id="f-mem" className="field-select" value={memory} onChange={(e) => setMemory(e.target.value)}>
                  {MEMORY.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="f-retry">Max retries</label>
                <input id="f-retry" className="field-input" type="number" min={0} value={retries} onChange={(e) => setRetries(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="f-alert">Alert email</label>
                <input id="f-alert" className="field-input" type="email" placeholder="oncall@team.io" value={alertEmail} onChange={(e) => setAlertEmail(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="f-owner">Owner</label>
                <input id="f-owner" className="field-input mono" value={owner} onChange={(e) => setOwner(e.target.value)} />
              </div>
            </div>
          </section>
        </div>

        <div className="cform-foot">
          <span className="cform-hint">
            {ready ? "Ready to create." : `Required: ${missing.join(", ")}`}
          </span>
          <div className="cform-actions">
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn primary" disabled={!ready} onClick={create}>Create pipeline</button>
          </div>
        </div>
      </div>
    </div>
  );
}