export type Status = "Failed" | "Success" | "Pending" | "Approved";
export type StageState = "ok" | "error" | "warn" | "skipped";

export interface Pipeline {
  id: string;
  name: string;
  run: string;
  kind: string;
  status: Status;
  duration: string;
  updated: string;
  stages: StageState[];
  owner: string;
  /** Failing stage detail - surfaced in the Debug drawer. */
  failure?: {
    stage: string;
    code: string;
    message: string;
    firstSeen: string;
    occurrences: number;
    trace: string[];
    file?: string;
    lang?: string;
    snippet?: string[];
    errorLine?: number; // 1-based index within snippet
  };
}

export const pipelines: Pipeline[] = [
  {
    id: "4821",
    name: "kafka_prod_ingestion",
    run: "#4821",
    kind: "streaming",
    owner: "you",
    status: "Failed",
    duration: "10h 30m",
    updated: "Just now",
    stages: ["ok", "error", "warn", "ok"],
    failure: {
      stage: "consume -> deserialize",
      code: "SerdeException",
      message: "Avro schema id 512 not found in registry for topic orders.v3",
      firstSeen: "Just now",
      occurrences: 10,
      trace: [
        "at io.confluent.kafka.serializers.KafkaAvroDeserializer.deserialize(:118)",
        "at pipeline.stages.Deserialize.apply(Deserialize.kt:44)",
        "at pipeline.runtime.StageRunner.run(StageRunner.kt:91)",
        "caused by: RestClientException: Subject 'orders.v3-value' not found; code 40401",
      ],
      file: "Deserialize.kt",
      lang: "kotlin",
      snippet: [
        "fun apply(record: ByteArray): GenericRecord {",
        "  val schemaId = readSchemaId(record)          // 512",
        "  val schema = registry.getById(schemaId)      // id not found",
        "  return deserializer.deserialize(schema, record)",
        "}",
      ],
      errorLine: 3,
    },
  },
  {
    id: "4820",
    name: "user_events_pipeline",
    run: "#4820",
    kind: "streaming",
    owner: "Omar",
    status: "Success",
    duration: "8h 12m",
    updated: "4 min ago",
    stages: ["ok", "ok", "ok", "ok"],
  },
  {
    id: "4819",
    name: "daily_batch_transform",
    run: "#4819",
    kind: "batch",
    owner: "you",
    status: "Pending",
    duration: "-",
    updated: "12 min ago",
    stages: ["ok", "ok", "error", "skipped"],
    failure: {
      stage: "transform -> aggregate",
      code: "OutOfMemoryError",
      message: "Executor 7 lost: Java heap space during shuffle of 4.2GB partition",
      firstSeen: "12 min ago",
      occurrences: 8,
      trace: [
        "at spark.sql.execution.aggregate.HashAggregateExec(:212)",
        "at spark.shuffle.sort.ShuffleExternalSorter.spill(:189)",
        "hint: raise spark.executor.memory or repartition upstream",
      ],
      file: "aggregate.py",
      lang: "python",
      snippet: [
        "def aggregate(df):",
        "    grouped = df.groupBy(\"user_id\")            # 4.2GB partition",
        "    result = grouped.agg(sum(\"amount\"))        # OOM on shuffle",
        "    return result.coalesce(1)",
      ],
      errorLine: 3,
    },
  },
  {
    id: "4818",
    name: "crm_migration_v2",
    run: "#4818",
    kind: "migration",
    owner: "Laima",
    status: "Approved",
    duration: "22h 05m",
    updated: "Yesterday",
    stages: ["ok", "ok", "ok", "ok"],
  },
  {
    id: "4517",
    name: "analytics_etl_job",
    run: "#4517",
    kind: "etl",
    owner: "you",
    status: "Failed",
    duration: "3h 44m",
    updated: "2 hours ago",
    stages: ["ok", "error", "skipped", "skipped"],
    failure: {
      stage: "load -> warehouse",
      code: "TimeoutError",
      message: "Connection to warehouse-primary timed out after 30000ms",
      firstSeen: "2 hours ago",
      occurrences: 4,
      trace: [
        "at db.pool.ConnectionPool.acquire(ConnectionPool.kt:77)",
        "at pipeline.stages.Load.write(Load.kt:63)",
        "hint: warehouse-primary reported 98% connection saturation",
      ],
      file: "Load.kt",
      lang: "kotlin",
      snippet: [
        "fun write(rows: List<Row>) {",
        "  val conn = pool.acquire(timeout = 30_000)    // times out",
        "  conn.use { it.batchInsert(rows) }",
        "}",
      ],
      errorLine: 2,
    },
  },
  {
    id: "4810",
    name: "s3_export_pipeline",
    run: "#4810",
    kind: "batch",
    owner: "Priya",
    status: "Success",
    duration: "1h 08m",
    updated: "3 hours ago",
    stages: ["ok", "ok", "ok", "ok"],
  },
];

export interface TroubleGroup {
  label: string;
  count: number;
  items: { name: string; errors: number; muted?: boolean }[];
}

export const troubleGroups: TroubleGroup[] = [
  {
    label: "Streaming",
    count: 24,
    items: [
      { name: "kafka_prod_ingestion", errors: 10 },
      { name: "user_events_pipeline", errors: 6 },
      { name: "realtime_cdc_stream", errors: 4, muted: true },
    ],
  },
  {
    label: "Batch",
    count: 5,
    items: [
      { name: "daily_batch_transform", errors: 8 },
      { name: "s3_export_pipeline", errors: 5 },
      { name: "archive_sync_job", errors: 3, muted: true },
    ],
  },
];

export const metrics = [
  { label: "Pipeline Duration", value: "36m 11s", sub: "+4m vs yesterday", tone: "warn" as const },
  { label: "Failed Requests", value: "324", sub: "avg latency 28ms", tone: "plain" as const },
  { label: "Server Response", value: "142ms", sub: "p95: 380ms - p99: 640ms", tone: "plain" as const },
  { label: "Active Pipelines", value: "41", sub: "6 paused - 2 queued", tone: "plain" as const },
];

/* ---------- Pipeline Status detail (image 1) ---------- */
export const graphNodes = {
  root: {
    eyebrow: "In progress",
    title: "hdfs_pronto",
    meta: "10 tasks succeeded - 11/15 1:00 PM",
    icon: "grid" as const,
  },
  edgeLabel: "10/11 tasks",
  children: [
    {
      eyebrow: "Completed",
      title: "Rheos-SQL",
      meta: "10 tasks succeeded - 11/15 1:00 PM",
      icon: "db" as const,
      end: "ok" as const,
    },
    {
      eyebrow: "In progress",
      title: "hd-aggregation",
      meta: "1 task failed - 11/15 1:00 PM",
      icon: "panel" as const,
      end: "err" as const,
    },
  ],
};

export const stageDurationBars = [
  { cat: "Batch", pct: 58 },
  { cat: "Streaming", pct: 78 },
  { cat: "Integrate", pct: 38 },
  { cat: "Migration", pct: 48 },
];

export const stageRows: { stage: string; status: Status; duration: string }[] = [
  { stage: "S1", status: "Failed", duration: "10 hrs, 30 mins" },
  { stage: "S2", status: "Success", duration: "10 hrs, 30 mins" },
  { stage: "S3", status: "Pending", duration: "10 hrs, 30 mins" },
  { stage: "S4", status: "Approved", duration: "10 hrs, 30 mins" },
  { stage: "S5", status: "Failed", duration: "10 hrs, 30 mins" },
  { stage: "S6", status: "Success", duration: "10 hrs, 30 mins" },
];

/* ---------- Command Center taxonomy (image 3) ---------- */
export type LensKey =
  | "failed" | "anomalies" | "debug" | "retry"
  | "drifts" | "pending" | "deps" | "scheduled"
  | "healthy" | "history" | "trends" | "fleet";

export interface Tier {
  id: "l1" | "l2" | "l3";
  badge: string;
  name: string;
  desc: string;
  action: string;
  roles: string;
  lenses: { key: LensKey; label: string; count: number }[];
}

export const tiers: Tier[] = [
  {
    id: "l1",
    badge: "L1",
    name: "Immediate action",
    desc: "Failures and anomalies that demand a response.",
    action: "Triage",
    roles: "Operators",
    lenses: [
      { key: "failed", label: "Failed pipelines", count: 8 },
      { key: "anomalies", label: "Active anomalies", count: 3 },
      { key: "debug", label: "One-click debug", count: 8 },
      { key: "retry", label: "Retry / rollback", count: 5 },
    ],
  },
  {
    id: "l2",
    badge: "L2",
    name: "Monitored",
    desc: "Trends and pending work to handle soon.",
    action: "Manage",
    roles: "Operators + Admins",
    lenses: [
      { key: "drifts", label: "Slow drifts", count: 6 },
      { key: "pending", label: "Pending runs", count: 5 },
      { key: "deps", label: "Dependency config", count: 12 },
      { key: "scheduled", label: "Scheduled transfers", count: 4 },
    ],
  },
  {
    id: "l3",
    badge: "L3",
    name: "Reference",
    desc: "Healthy state and history for context.",
    action: "Monitor",
    roles: "Platform Engineers",
    lenses: [
      { key: "healthy", label: "Healthy pipelines", count: 28 },
      { key: "history", label: "Historical runs", count: 412 },
      { key: "trends", label: "Trend analysis", count: 9 },
      { key: "fleet", label: "Fleet overview", count: 41 },
    ],
  },
];

/* ---------- Ownership (operator vs admin scope) ---------- */
export const CURRENT_USER = "you";
export const isMine = (p: Pipeline) => p.owner === CURRENT_USER;

/* ============================================================
   OBSERVABILITY (third page): APM / Logs / Warnings
   ============================================================ */
export type Health = "healthy" | "degraded" | "down";

export interface Service {
  name: string; kind: string; health: Health;
  p50: string; p95: string; err: string; rpm: string;
}
export const services: Service[] = [
  { name: "kafka_prod_ingestion", kind: "streaming", health: "down",     p50: "40ms",  p95: "380ms", err: "8.2%", rpm: "1.2k" },
  { name: "user_events_pipeline", kind: "streaming", health: "healthy",  p50: "22ms",  p95: "90ms",  err: "0.1%", rpm: "3.4k" },
  { name: "daily_batch_transform",kind: "batch",     health: "degraded", p50: "180ms", p95: "640ms", err: "2.4%", rpm: "120" },
  { name: "analytics_etl_job",    kind: "etl",        health: "down",     p50: "95ms",  p95: "30s",   err: "5.0%", rpm: "48" },
  { name: "crm_migration_v2",     kind: "migration",  health: "healthy",  p50: "60ms",  p95: "210ms", err: "0.0%", rpm: "12" },
  { name: "s3_export_pipeline",   kind: "batch",      health: "healthy",  p50: "70ms",  p95: "180ms", err: "0.3%", rpm: "310" },
];

export const apmStats = [
  { label: "Apdex score", value: "0.94", sub: "target 0.90", tone: "good" as const },
  { label: "p95 latency", value: "380ms", sub: "+42ms vs 1h", tone: "warn" as const },
  { label: "Throughput", value: "1.2k/min", sub: "requests", tone: "plain" as const },
  { label: "Error rate", value: "2.1%", sub: "+0.6% vs 1h", tone: "bad" as const },
];

export type LogLevel = "error" | "warn" | "info" | "debug";
export interface LogLine { t: string; level: LogLevel; svc: string; msg: string; }
export const logs: LogLine[] = [
  { t: "12:04:41.882", level: "error", svc: "kafka_prod_ingestion", msg: "SerdeException: Avro schema id 512 not found for topic orders.v3" },
  { t: "12:04:41.410", level: "warn",  svc: "kafka_prod_ingestion", msg: "consumer lag rising: 41k records behind on partition 3" },
  { t: "12:03:58.204", level: "info",  svc: "user_events_pipeline", msg: "checkpoint committed at offset 9,884,102" },
  { t: "12:03:12.771", level: "error", svc: "analytics_etl_job",    msg: "TimeoutError: warehouse-primary connection timed out after 30000ms" },
  { t: "12:02:55.019", level: "debug", svc: "s3_export_pipeline",   msg: "flushed 512 objects to s3://exports/2026-08-15/" },
  { t: "12:02:31.640", level: "warn",  svc: "daily_batch_transform",msg: "executor 7 memory at 92% during shuffle" },
  { t: "12:01:47.222", level: "info",  svc: "crm_migration_v2",     msg: "stage 4/4 approved by @laima" },
  { t: "12:01:05.983", level: "error", svc: "daily_batch_transform",msg: "OutOfMemoryError: Java heap space during 4.2GB shuffle" },
  { t: "12:00:39.114", level: "debug", svc: "user_events_pipeline", msg: "rebalance complete: assigned 6 partitions" },
  { t: "11:59:52.470", level: "info",  svc: "s3_export_pipeline",   msg: "run #4810 finished in 1h 08m" },
];

export type AlertSev = "critical" | "warning" | "info";
export interface AlertItem {
  id: string; sev: AlertSev; title: string; desc: string;
  source: string; time: string; status: "firing" | "resolved";
}
export const alerts: AlertItem[] = [
  { id: "AL-812", sev: "critical", title: "Ingestion pipeline down", desc: "kafka_prod_ingestion failing on deserialize; 10 errors in 5m.", source: "kafka_prod_ingestion", time: "2m ago", status: "firing" },
  { id: "AL-809", sev: "critical", title: "Warehouse connection saturation", desc: "warehouse-primary at 98% connections; loads timing out.", source: "analytics_etl_job", time: "2h ago", status: "firing" },
  { id: "AL-804", sev: "warning",  title: "Executor memory pressure", desc: "daily_batch_transform shuffle spilling to disk repeatedly.", source: "daily_batch_transform", time: "12m ago", status: "firing" },
  { id: "AL-798", sev: "warning",  title: "p95 latency above SLO", desc: "p95 380ms exceeds 300ms target for streaming tier.", source: "streaming tier", time: "18m ago", status: "firing" },
  { id: "AL-781", sev: "info",     title: "Scheduled maintenance", desc: "Registry upgrade window opens tonight 01:00 UTC.", source: "schema-registry", time: "1h ago", status: "resolved" },
  { id: "AL-777", sev: "warning",  title: "Consumer lag recovered", desc: "user_events_pipeline lag back under threshold.", source: "user_events_pipeline", time: "3h ago", status: "resolved" },
];