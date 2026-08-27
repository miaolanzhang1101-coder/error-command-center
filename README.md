# Pipeline Command Center

A dark-blue pipeline operations console built with **React + TypeScript + Vite**.
Three connected views, switchable from the left rail:

1. **Command Center** — organizes all 41 pipelines into three urgency tiers
   (matches the L1 / L2 / L3 layout):
   - **L1 · Immediate action** (Triage · Operators) — Failed pipelines, Active anomalies,
     One-click debug, Retry / rollback.
   - **L2 · Monitored** (Manage · Operators + Admins) — Slow drifts, Pending runs,
     Dependency config, Scheduled transfers.
   - **L3 · Reference** (Monitor · Platform Engineers) — Healthy pipelines, Historical runs,
     Trend analysis, Fleet overview.
   Each lens routes into the Summary (filtered) or straight to the Status detail.

2. **Pipeline Status** — the detail view: task-graph (hdfs_pronto → Rheos-SQL / hd-aggregation)
   on a dotted canvas, a **Stage Duration** chart by pipeline type, and a per-stage
   status/duration table. `Open Debug` surfaces the error drawer.

3. **Pipeline Summary** — metric cards, the pipeline table (filter tabs + Debug/Retry/Cancel),
   and the Troubleshooting sidebar. Clicking a row opens its Status detail.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
```

Production build: `npm run build && npm run preview`

## Files

```
src/
  App.tsx            # shell: left rail, top bar, view switching, debug drawer
  CommandCenter.tsx  # L1/L2/L3 tier organization
  PipelineStatus.tsx # task graph + stage duration detail
  Summary.tsx        # metrics + table + troubleshooting
  data.ts            # pipelines, tiers, graph, stage rows (edit to plug in real data)
  icons.tsx          # shared inline icons
  index.css          # dark-blue design tokens + all styling
  main.tsx           # React entry
```

Swap the mock data in `src/data.ts` for a real API response — the exported types
(`Pipeline`, `Tier`, `stageRows`, `graphNodes`) define the shape the UI expects.
