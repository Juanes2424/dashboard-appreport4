'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, Cell,
} from 'recharts';
import {
  Search, Bell, Activity, Cpu, TrendingDown, TrendingUp,
  Zap, ChevronRight, Clock, Terminal, Target, Layers,
  Database, Monitor, GitBranch, MemoryStick, CheckCircle2,
  AlertCircle, FlaskConical,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

interface DataPoint {
  second: number;
  cpu: number;
  rss: number;
  vsz: number;
  threads: number;
}

interface ScenarioStats {
  name: string;
  label: string;
  duration: number;
  peakCpu: number;
  avgCpu: number;
  steadyCpu: number;
  peakRss: number;
  startRss: number;
  endRss: number;
  rssReduction: number;
  rssReductionPct: number;
  cleanupEvents: number;
  peakThreads: number;
  finalThreads: number;
}

interface AllData {
  insights: DataPoint[];
  log: DataPoint[];
  budget: DataPoint[];
}

type Tab = 'overview' | 'Insights' | 'Log' | 'Budget';

// ─── Scenario metadata ────────────────────────────────────────────────────────

const SCENARIOS = {
  Insights: {
    num: 1,
    color: '#7C3AED',
    lightColor: '#EDE9FE',
    bgColor: '#F5F3FF',
    tag: 'Scenario 1',
    title: 'Chart Navigation, Category Drilldown & Animated Financial Breakdown',
    subtitle: "DimeApp's most graphically intensive surface",
    whyRelevant:
      'The Insights screen forces all four major performance subsystems to operate simultaneously: the rendering pipeline (animated bar charts, drawingGroup() offscreen compositing), the data layer (Core Data fetches triggered by gestures), the memory subsystem (full view-graph replacement on every save via .id(refreshID)), and the concurrency model (SwiftUI AsyncRenderer thread driving the display link independently of the main thread).',
    userFlow: [
      'Select Insights tab, observe initial chart render',
      'Toggle timeframe popover between Week, Month, and Year',
      'Swipe horizontally across historical periods in each timeframe',
      'Tap individual chart bars to select a day/month/year segment',
      'Tap category breakdown rows to enter drilldown mode',
      'Clear selection, switch category, toggle income vs expense',
      'Add a new transaction and observe NSManagedObjectContextDidSave-triggered chart refresh',
    ],
    setup: {
      duration: '233 s (~4 min)',
      pid: '23968',
      sessionStart: '2026-05-15 · 22:31:37 UTC',
      script: 'profile_scenario.sh insights --duration 4m',
      status: 'complete' as const,
    },
  },
  Log: {
    num: 2,
    color: '#2563EB',
    lightColor: '#DBEAFE',
    bgColor: '#EFF6FF',
    tag: 'Scenario 2',
    title: 'Scroll, Search, Filter, Swipe Delete, Photo Export & Recurring Refresh',
    subtitle: "DimeApp's primary data-browsing surface",
    whyRelevant:
      'TransactionsList uses @SectionedFetchRequest with a LazyVStack that does not recycle cells, causing the view graph to grow with every new section scrolled into view. Search fires a full @SectionedFetchRequest replacement on every keystroke. ImageRenderer for Save as Photo runs synchronously on the main thread. Every DataController.save() unconditionally calls WidgetCenter.reloadAllTimelines(), triggering a cross-process wakeup — making this scenario the highest-risk for main-thread contention.',
    userFlow: [
      'Navigate to Log with 3 000+ transactions',
      'Fast-scroll from most recent to oldest section and back (×2)',
      'Open filter popover and cycle through Category, Day, Week, Month, Recurring',
      'Step through consecutive date periods, scroll each result set',
      'Type-ahead search: enter query character by character (pause every 3 chars)',
      'Long-press section header → Save as Photo (invokes ImageRenderer)',
      'Swipe-to-delete: cancel, then confirm deletion on a different row',
      'Background app for 5 s then foreground to trigger updateRecurringTransactions()',
    ],
    setup: {
      duration: '299 s (~5 min)',
      pid: '69534',
      sessionStart: '2026-05-16 · 03:10:19 UTC',
      script: 'profile_scenario.sh log --duration 5m',
      status: 'complete' as const,
    },
  },
  Budget: {
    num: 3,
    color: '#059669',
    lightColor: '#D1FAE5',
    bgColor: '#ECFDF5',
    tag: 'Scenario 3',
    title: 'Dashboard, Transaction Mutation, Widget Timeline Refresh & iCloud Sync',
    subtitle: 'Strongest scenario for cross-subsystem mobile architecture',
    whyRelevant:
      'A single transaction save crosses four system boundaries: the Core Data persistence layer, the WidgetKit extension process (via WidgetCenter.reloadAllTimelines()), the CloudKit network stack (via NSPersistentCloudKitContainer), and the main app view hierarchy (via NSManagedObjectContextDidSave). The Budget view also features three custom CPU-driven renderers: DonutSemicircle (trigonometric Path operations), AnimatedCurvedBarGraph (animated progress fills), and CrookedText (per-character curved text layout).',
    userFlow: [
      'Open Budget tab with overall and category budgets populated',
      'Scroll dashboard — observe DonutSemicircle, category cards, CrookedText',
      'Open a category detail view — observe AnimatedCurvedBarGraph entry animation',
      'Add a new expense linked to the category budget and save',
      'Edit a budget amount and save',
      'Background app to allow WidgetKit timeline reload to complete',
      'Re-open and navigate Log → Insights → Budget to observe post-save invalidation',
    ],
    setup: {
      duration: '291 s (~5 min)',
      pid: '28411',
      sessionStart: '2026-05-15 · 22:38:34 UTC',
      script: 'profile_scenario.sh budget --duration 5m',
      status: 'complete' as const,
    },
  },
} as const;

type ScenarioName = keyof typeof SCENARIOS;
const SCENARIO_NAMES: ScenarioName[] = ['Insights', 'Log', 'Budget'];

// ─── CSV utilities ────────────────────────────────────────────────────────────

function parseCSV(text: string): DataPoint[] {
  const lines = text.trim().split('\n').slice(1).filter(Boolean);
  if (!lines.length) return [];
  const startMs = new Date(lines[0].split(',')[0]).getTime();
  return lines
    .map((line) => {
      const p = line.split(',');
      return {
        second: Math.round((new Date(p[0]).getTime() - startMs) / 1000),
        cpu: parseFloat(p[2]),
        rss: Math.round(parseInt(p[3]) / 1024),
        vsz: Math.round(parseInt(p[4]) / 1024 / 1024),
        threads: parseInt(p[5]),
      };
    })
    .filter((d) => !isNaN(d.cpu) && !isNaN(d.rss));
}

function computeStats(
  pts: DataPoint[],
  name: string,
  label: string,
  duration: number,
): ScenarioStats {
  const cpus = pts.map((p) => p.cpu);
  const rssMB = pts.map((p) => p.rss);
  const threads = pts.map((p) => p.threads);
  const steady = cpus.slice(8);
  const peakCpu = Math.max(...cpus);
  const avgCpu = cpus.reduce((a, b) => a + b, 0) / cpus.length;
  const steadyCpu = steady.reduce((a, b) => a + b, 0) / steady.length;
  const peakRss = Math.max(...rssMB);
  const startRss = rssMB[0];
  const endRss = rssMB[rssMB.length - 1];
  const rssReduction = startRss - endRss;
  let cleanupEvents = 0;
  for (let i = 1; i < rssMB.length; i++) {
    if (rssMB[i - 1] - rssMB[i] >= 3) cleanupEvents++;
  }
  return {
    name,
    label,
    duration,
    peakCpu,
    avgCpu,
    steadyCpu,
    peakRss,
    startRss,
    endRss,
    rssReduction,
    rssReductionPct: Math.round((rssReduction / startRss) * 100),
    cleanupEvents,
    peakThreads: Math.max(...threads),
    finalThreads: threads[threads.length - 1],
  };
}

function mergeSeries(data: AllData, key: keyof DataPoint, step = 3) {
  const maxDur = Math.max(
    data.insights[data.insights.length - 1]?.second ?? 0,
    data.log[data.log.length - 1]?.second ?? 0,
    data.budget[data.budget.length - 1]?.second ?? 0,
  );
  const maps: Record<string, Map<number, number>> = {
    Insights: new Map(data.insights.map((p) => [p.second, p[key] as number])),
    Log: new Map(data.log.map((p) => [p.second, p[key] as number])),
    Budget: new Map(data.budget.map((p) => [p.second, p[key] as number])),
  };
  const result = [];
  for (let t = 0; t <= maxDur; t += step) {
    const pt: Record<string, number | null> = { second: t };
    for (const [n, map] of Object.entries(maps)) {
      pt[n] = map.get(t) ?? map.get(t - 1) ?? map.get(t + 1) ?? null;
    }
    result.push(pt);
  }
  return result;
}

// ─── Shared UI helpers ────────────────────────────────────────────────────────

const CustomTooltip = ({
  active,
  payload,
  label,
  unit = '',
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: number;
  unit?: string;
}) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-xl border border-gray-100 p-3 text-sm min-w-[160px]">
      <p className="text-gray-400 mb-2 font-medium text-xs">T + {label}s</p>
      {payload.map((entry) => (
        <div key={entry.name} className="flex items-center justify-between gap-4 mb-1">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: entry.color }} />
            <span className="text-gray-600 text-xs">{entry.name}</span>
          </span>
          <span className="font-semibold text-gray-900 text-xs">
            {entry.value != null ? `${Number(entry.value).toFixed(1)}${unit}` : '—'}
          </span>
        </div>
      ))}
    </div>
  );
};

function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trendLabel,
  trend,
  color,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ElementType;
  trendLabel?: string;
  trend?: 'up' | 'down';
  color: 'violet' | 'blue' | 'emerald' | 'rose';
}) {
  const c = {
    violet: { iconBg: 'bg-violet-100', icon: 'text-violet-600', pill: 'bg-violet-50 text-violet-600' },
    blue:   { iconBg: 'bg-blue-100',   icon: 'text-blue-600',   pill: 'bg-blue-50 text-blue-600'   },
    emerald:{ iconBg: 'bg-emerald-100',icon: 'text-emerald-600',pill: 'bg-emerald-50 text-emerald-600'},
    rose:   { iconBg: 'bg-rose-100',   icon: 'text-rose-600',   pill: 'bg-rose-50 text-rose-600'   },
  }[color];
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between mb-3">
        <div className={`w-10 h-10 ${c.iconBg} rounded-xl flex items-center justify-center`}>
          <Icon size={20} className={c.icon} />
        </div>
        {trendLabel && (
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 ${c.pill}`}>
            {trend === 'up' ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
            {trendLabel}
          </span>
        )}
      </div>
      <p className="text-3xl font-bold text-gray-900 mt-1">{value}</p>
      <p className="text-sm font-semibold text-gray-700 mt-0.5">{title}</p>
      <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>
    </div>
  );
}

function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl font-bold text-gray-900">{title}</h2>
      <p className="text-sm text-gray-400 mt-0.5">{subtitle}</p>
    </div>
  );
}

// ─── Header ───────────────────────────────────────────────────────────────────

function Header({ activeTab, onTabChange }: { activeTab: Tab; onTabChange: (t: Tab) => void }) {
  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Dashboard' },
    { id: 'Insights', label: 'Insights' },
    { id: 'Log', label: 'Log' },
    { id: 'Budget', label: 'Budget' },
  ];
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between px-8 py-4 bg-white/60 backdrop-blur-xl border-b border-white/40">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center shadow-md shadow-violet-200">
          <Cpu size={18} className="text-white" />
        </div>
        <span className="text-lg font-bold text-gray-900">Performance Dashboard</span>
      </div>

      <nav className="flex items-center gap-1 bg-gray-100/80 rounded-2xl p-1">
        {tabs.map(({ id, label }) => {
          const sc = SCENARIOS[id as ScenarioName];
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => onTabChange(id)}
              className="px-5 py-2 rounded-xl text-sm font-semibold transition-all relative"
              style={
                isActive && sc
                  ? { background: sc.color, color: '#fff' }
                  : isActive
                  ? { background: '#111827', color: '#fff' }
                  : {}
              }
            >
              {!isActive && (
                <span className="text-gray-500 hover:text-gray-900">{label}</span>
              )}
              {isActive && label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2">
        <button className="w-9 h-9 rounded-xl bg-white shadow-sm border border-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-700 transition-colors">
          <Search size={16} />
        </button>
        <button className="w-9 h-9 rounded-xl bg-white shadow-sm border border-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-700 transition-colors">
          <Bell size={16} />
        </button>
      </div>
    </header>
  );
}

// ─── Overview page ────────────────────────────────────────────────────────────

function OverviewPage({
  stats,
  data,
}: {
  stats: Record<ScenarioName, ScenarioStats>;
  data: AllData;
}) {
  const mergedCpu = useMemo(() => mergeSeries(data, 'cpu', 3), [data]);
  const mergedRss = useMemo(() => mergeSeries(data, 'rss', 3), [data]);

  const comparisonData = SCENARIO_NAMES.map((name) => ({
    name,
    'Steady CPU (%)': parseFloat(stats[name].steadyCpu.toFixed(2)),
    'Peak CPU (%)': parseFloat(stats[name].peakCpu.toFixed(1)),
  }));

  const memData = SCENARIO_NAMES.map((name) => ({
    name,
    Start: stats[name].startRss,
    Peak: stats[name].peakRss,
    End: stats[name].endRss,
  }));

  const radarData = [
    { metric: 'Low CPU', ...Object.fromEntries(SCENARIO_NAMES.map((n) => [n, Math.max(0, 10 - stats[n].steadyCpu * 2)])) },
    { metric: 'Memory Efficiency', ...Object.fromEntries(SCENARIO_NAMES.map((n) => [n, Math.min(10, stats[n].rssReductionPct / 5)])) },
    { metric: 'Thread Control', ...Object.fromEntries(SCENARIO_NAMES.map((n) => [n, Math.max(0, 10 - stats[n].peakThreads)])) },
    { metric: 'Stability', ...Object.fromEntries(SCENARIO_NAMES.map((n) => [n, Math.max(0, 10 - stats[n].cleanupEvents)])) },
    { metric: 'Launch Speed', ...Object.fromEntries(SCENARIO_NAMES.map((n) => [n, Math.max(0, 10 - stats[n].peakCpu / 10)])) },
  ];

  return (
    <div className="space-y-8">

      {/* ── Hero ──────────────────────────────────────────────────────── */}
      <div className="card p-8">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xs font-bold uppercase tracking-widest text-violet-500 bg-violet-50 px-3 py-1 rounded-full">
              Runtime Profiling
            </span>
            <span className="text-xs text-gray-400">DimeApp v2.1.4 · iOS Simulator · iPhone 16 Pro</span>
          </div>
          <h1 className="text-4xl font-extrabold text-gray-900 leading-tight">
            DimeApp Runtime<br />Performance Analysis
          </h1>
          <p className="text-gray-500 mt-3 text-base leading-relaxed max-w-2xl">
            Three user scenarios were profiled under Release build conditions on the iOS Simulator to characterise
            CPU utilisation, physical memory footprint, virtual address space growth, and thread lifecycle behaviour
            across DimeApp&apos;s most performance-sensitive screens.
          </p>
          <div className="flex items-center gap-4 mt-5 flex-wrap">
            {[
              { label: '3 Scenarios', sub: 'Insights · Log · Budget' },
              { label: '~823 samples', sub: '1 s interval via ps(1)' },
              { label: '~14 min total', sub: 'Profiling time' },
              { label: 'Release build', sub: 'xcodebuild -configuration Release' },
            ].map(({ label, sub }) => (
              <div key={label} className="flex flex-col bg-gray-50 rounded-2xl px-4 py-2.5">
                <span className="text-sm font-bold text-gray-900">{label}</span>
                <span className="text-xs text-gray-400">{sub}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Methodology ───────────────────────────────────────────────── */}
      <div className="card p-7">
        <div className="flex items-center gap-2 mb-5">
          <FlaskConical size={18} className="text-gray-400" />
          <h2 className="text-xl font-bold text-gray-900">Measurement Methodology</h2>
        </div>
        <div className="grid grid-cols-3 gap-5">
          {[
            {
              icon: Target,
              label: 'Target Device',
              value: 'iOS Simulator — iPhone 16 Pro',
              sub: 'UDID 35C9BFC3-A9DF-454C-85DD-0C418B2B1A89',
            },
            {
              icon: Terminal,
              label: 'Build',
              value: 'Release · xcodebuild -configuration Release -quiet',
              sub: 'com.rafaelsoh.dime · DimeApp 2.1.4 (1)',
            },
            {
              icon: Monitor,
              label: 'Runtime Collector',
              value: 'scripts/collect_runtime_metrics.sh',
              sub: 'Polls ps(1) at 1-second intervals via simulator path',
            },
            {
              icon: Database,
              label: 'Metrics Collected',
              value: 'CPU %, RSS, VSZ, Thread count',
              sub: 'Per-process via ps — logged to timestamped CSV',
            },
            {
              icon: Layers,
              label: 'Call-stack Analysis',
              value: 'macOS sample(1) — 5 s window, 1 ms granularity',
              sub: '~4 150 samples captured at end of each session',
            },
            {
              icon: GitBranch,
              label: 'Output Files',
              value: '<timestamp>-<scenario>-runtime.csv',
              sub: 'Plus sample.txt and vmmap.txt per scenario',
            },
          ].map(({ icon: Icon, label, value, sub }) => (
            <div key={label} className="flex gap-3">
              <div className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Icon size={16} className="text-gray-500" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-0.5">{label}</p>
                <p className="text-sm font-semibold text-gray-800">{value}</p>
                <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Scenario descriptions ──────────────────────────────────────── */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <h2 className="text-2xl font-bold text-gray-900">Scenarios</h2>
          <span className="text-sm text-gray-400">· click a tab above to explore charts for each scenario</span>
        </div>
        <div className="grid grid-cols-3 gap-5">
          {SCENARIO_NAMES.map((name) => {
            const sc = SCENARIOS[name];
            const s = stats[name];
            return (
              <div
                key={name}
                className="card flex flex-col overflow-hidden"
                style={{ borderTop: `4px solid ${sc.color}` }}
              >
                <div className="p-6 flex-1">
                  {/* Badge + status */}
                  <div className="flex items-center justify-between mb-4">
                    <span
                      className="text-xs font-bold px-3 py-1 rounded-full"
                      style={{ background: sc.lightColor, color: sc.color }}
                    >
                      {sc.tag}
                    </span>
                    <span className="flex items-center gap-1 text-xs font-medium">
                      {sc.setup.status === 'complete' ? (
                        <><CheckCircle2 size={13} className="text-emerald-500" /><span className="text-emerald-600">Complete</span></>
                      ) : (
                        <><AlertCircle size={13} className="text-amber-500" /><span className="text-amber-600">Data Pending</span></>
                      )}
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="text-lg font-bold text-gray-900 leading-snug mb-1">{sc.title}</h3>
                  <p className="text-xs text-gray-400 mb-3">{sc.subtitle}</p>

                  {/* Why relevant */}
                  <p className="text-sm text-gray-600 leading-relaxed mb-4">{sc.whyRelevant}</p>

                  {/* User flow */}
                  <div className="mb-4">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">User Flow</p>
                    <ol className="space-y-1">
                      {sc.userFlow.map((step, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs text-gray-600">
                          <span
                            className="w-4 h-4 rounded-full flex items-center justify-center text-white font-bold text-[10px] flex-shrink-0 mt-0.5"
                            style={{ background: sc.color }}
                          >
                            {i + 1}
                          </span>
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* Setup */}
                  <div className="bg-gray-50 rounded-2xl p-3 space-y-1.5 mb-4">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Execution</p>
                    {[
                      { label: 'Duration', value: sc.setup.duration },
                      { label: 'PID', value: sc.setup.pid },
                      { label: 'Session start', value: sc.setup.sessionStart },
                      { label: 'Script', value: sc.setup.script },
                    ].map(({ label, value }) => (
                      <div key={label} className="flex items-start justify-between gap-2">
                        <span className="text-xs text-gray-400">{label}</span>
                        <span className="text-xs font-mono font-semibold text-gray-700 text-right">{value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Key metrics */}
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'Peak CPU', value: `${s.peakCpu.toFixed(1)}%` },
                      { label: 'Steady CPU', value: `${s.steadyCpu.toFixed(2)}%` },
                      { label: 'Peak RSS', value: `${s.peakRss} MB` },
                      { label: 'RSS Drop', value: `${s.rssReductionPct}%` },
                      { label: 'Cleanup events', value: `${s.cleanupEvents}×` },
                      { label: 'Thread range', value: `${s.peakThreads} → ${s.finalThreads}` },
                    ].map(({ label, value }) => (
                      <div key={label} className="rounded-xl px-3 py-2" style={{ background: sc.bgColor }}>
                        <p className="text-[10px] text-gray-400 font-medium">{label}</p>
                        <p className="text-sm font-bold" style={{ color: sc.color }}>{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Cross-scenario comparison charts ─────────────────────────── */}
      <div>
        <div className="mb-4">
          <h2 className="text-2xl font-bold text-gray-900">Cross-Scenario Comparison</h2>
          <p className="text-sm text-gray-400 mt-0.5">Aggregate metrics visualised across all three scenarios</p>
        </div>

        {/* Row 1: CPU + RSS over time side by side */}
        <div className="grid grid-cols-2 gap-5 mb-5">
          <div className="card p-6">
            <SectionTitle title="CPU Usage Over Time" subtitle="All 3 scenarios · 1 s resolution · sampled every 3 s" />
            <div className="flex gap-5 mb-3">
              {SCENARIO_NAMES.map((n) => (
                <span key={n} className="flex items-center gap-1.5 text-xs text-gray-500">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: SCENARIOS[n].color }} />{n}
                </span>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={mergedCpu} margin={{ top: 5, right: 8, bottom: 0, left: -12 }}>
                <defs>
                  {SCENARIO_NAMES.map((n) => (
                    <linearGradient key={n} id={`ov-cpu-${n}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={SCENARIOS[n].color} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={SCENARIOS[n].color} stopOpacity={0} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
                <XAxis dataKey="second" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}s`} interval={60} />
                <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} width={34} />
                <Tooltip content={<CustomTooltip unit="%" />} />
                {SCENARIO_NAMES.map((n) => (
                  <Area key={n} type="monotone" dataKey={n} stroke={SCENARIOS[n].color} strokeWidth={2} fill={`url(#ov-cpu-${n})`} dot={false} connectNulls />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="card p-6">
            <SectionTitle title="Memory (RSS) Over Time" subtitle="Physical memory per scenario — drops = reclamation events" />
            <div className="flex gap-5 mb-3">
              {SCENARIO_NAMES.map((n) => (
                <span key={n} className="flex items-center gap-1.5 text-xs text-gray-500">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: SCENARIOS[n].color }} />{n}
                </span>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={mergedRss} margin={{ top: 5, right: 8, bottom: 0, left: -6 }}>
                <defs>
                  {SCENARIO_NAMES.map((n) => (
                    <linearGradient key={n} id={`ov-rss-${n}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={SCENARIOS[n].color} stopOpacity={0.2} />
                      <stop offset="95%" stopColor={SCENARIOS[n].color} stopOpacity={0} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
                <XAxis dataKey="second" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}s`} interval={60} />
                <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}`} width={40} />
                <Tooltip content={<CustomTooltip unit=" MB" />} />
                {SCENARIO_NAMES.map((n) => (
                  <Area key={n} type="monotone" dataKey={n} stroke={SCENARIOS[n].color} strokeWidth={2} fill={`url(#ov-rss-${n})`} dot={false} connectNulls />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Row 2: Bar charts + radar */}
        <div className="grid grid-cols-3 gap-5">
          <div className="card p-6">
            <SectionTitle title="CPU: Avg vs Peak" subtitle="Steady-state average vs launch spike" />
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={comparisonData} margin={{ top: 5, right: 8, bottom: 0, left: -12 }} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} width={34} />
                <Tooltip contentStyle={{ borderRadius: '1rem', border: '1px solid #f0f0f5', fontSize: 12 }} cursor={{ fill: 'rgba(0,0,0,0.03)' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Steady CPU (%)" radius={[5, 5, 0, 0]}>
                  {comparisonData.map((d) => (
                    <Cell key={d.name} fill={SCENARIOS[d.name as ScenarioName].color} fillOpacity={0.6} />
                  ))}
                </Bar>
                <Bar dataKey="Peak CPU (%)" radius={[5, 5, 0, 0]}>
                  {comparisonData.map((d) => (
                    <Cell key={d.name} fill={SCENARIOS[d.name as ScenarioName].color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="card p-6">
            <SectionTitle title="Memory Stats (MB)" subtitle="RSS at session start, peak, and end" />
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={memData} margin={{ top: 5, right: 8, bottom: 0, left: -12 }} barGap={3}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} width={38} domain={[80, 240]} />
                <Tooltip contentStyle={{ borderRadius: '1rem', border: '1px solid #f0f0f5', fontSize: 12 }} cursor={{ fill: 'rgba(0,0,0,0.03)' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Start" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Peak" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="End" radius={[4, 4, 0, 0]}>
                  {memData.map((d) => (
                    <Cell key={d.name} fill={SCENARIOS[d.name as ScenarioName].color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="card p-6">
            <SectionTitle title="Performance Radar" subtitle="Multi-dimensional comparison (0 – 10 scale)" />
            <ResponsiveContainer width="100%" height={220}>
              <RadarChart data={radarData} margin={{ top: 5, right: 15, bottom: 5, left: 15 }}>
                <PolarGrid stroke="#e5e7eb" />
                <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10, fill: '#6b7280' }} />
                <PolarRadiusAxis angle={30} domain={[0, 10]} tick={false} axisLine={false} />
                {SCENARIO_NAMES.map((n) => (
                  <Radar key={n} name={n} dataKey={n} stroke={SCENARIOS[n].color} fill={SCENARIOS[n].color} fillOpacity={0.1} strokeWidth={2} />
                ))}
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="pb-4 text-center text-xs text-gray-300">
        DimeApp v2.1.4 · iOS Simulator iPhone 16 Pro · Release build · 2026-05-15
      </div>
    </div>
  );
}

// ─── Scenario detail page ─────────────────────────────────────────────────────

function ScenarioPage({
  name,
  pts,
  stats,
  data,
}: {
  name: ScenarioName;
  pts: DataPoint[];
  stats: ScenarioStats;
  data: AllData;
}) {
  const sc = SCENARIOS[name];
  const mergedThreads = useMemo(() => mergeSeries(data, 'threads', 2), [data]);

  return (
    <div className="space-y-5">

      {/* ── Scenario header ───────────────────────────────────────────── */}
      <div className="card p-7" style={{ borderLeft: `5px solid ${sc.color}` }}>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-bold px-3 py-1 rounded-full" style={{ background: sc.lightColor, color: sc.color }}>
                {sc.tag}
              </span>
              {sc.setup.status === 'complete' ? (
                <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium">
                  <CheckCircle2 size={13} className="text-emerald-500" /> Complete
                </span>
              ) : (
                <span className="flex items-center gap-1 text-xs text-amber-600 font-medium">
                  <AlertCircle size={13} className="text-amber-500" /> Analysis Data Pending
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-1">{sc.title}</h2>
            <p className="text-gray-500 text-sm max-w-3xl leading-relaxed">{sc.whyRelevant}</p>
          </div>
          {/* Stat pills */}
          <div className="grid grid-cols-2 gap-2 ml-8 flex-shrink-0">
            {[
              { label: 'Duration', value: sc.setup.duration },
              { label: 'Peak CPU', value: `${stats.peakCpu.toFixed(1)}%` },
              { label: 'Steady CPU', value: `${stats.steadyCpu.toFixed(2)}%` },
              { label: 'RSS Drop', value: `${stats.rssReductionPct}%` },
              { label: 'Cleanup events', value: `${stats.cleanupEvents}×` },
              { label: 'Threads', value: `${stats.peakThreads} → ${stats.finalThreads}` },
            ].map(({ label, value }) => (
              <div key={label} className="rounded-xl px-3 py-2 text-right" style={{ background: sc.bgColor }}>
                <p className="text-[10px] text-gray-400">{label}</p>
                <p className="text-sm font-bold" style={{ color: sc.color }}>{value}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Metric cards ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-4 gap-4">
        <MetricCard title="Peak CPU at launch" value={`${stats.peakCpu.toFixed(1)}%`} subtitle="First sample of session" icon={Activity} trendLabel="Launch spike" trend="up" color="violet" />
        <MetricCard title="Steady-state CPU" value={`${stats.steadyCpu.toFixed(2)}%`} subtitle="Avg after first 8 seconds" icon={Cpu} trendLabel="Efficient" trend="down" color="emerald" />
        <MetricCard title="Peak private memory" value={`${stats.peakRss} MB`} subtitle={`Start ${stats.startRss} MB · End ${stats.endRss} MB`} icon={MemoryStick} color="blue" />
        <MetricCard title="Memory reclaimed" value={`${stats.rssReduction} MB`} subtitle={`${stats.rssReductionPct}% total RSS reduction · ${stats.cleanupEvents} events`} icon={Zap} trendLabel={`${stats.cleanupEvents} events`} trend="down" color="rose" />
      </div>

      {/* ── CPU + RSS full resolution ──────────────────────────────── */}
      <div className="grid grid-cols-2 gap-5">
        <div className="card p-6">
          <SectionTitle title="CPU % Over Time" subtitle="Full resolution — every sample point" />
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={pts} margin={{ top: 5, right: 8, bottom: 0, left: -12 }}>
              <defs>
                <linearGradient id="sc-cpu" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={sc.color} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={sc.color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
              <XAxis dataKey="second" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}s`} interval={Math.floor(pts.length / 6)} />
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} width={34} />
              <Tooltip
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <div className="bg-white/95 rounded-2xl shadow-xl border border-gray-100 p-3 text-xs">
                      <p className="text-gray-400 mb-1">T + {label}s</p>
                      <p className="font-bold" style={{ color: sc.color }}>CPU: {Number(payload[0]?.value).toFixed(1)}%</p>
                    </div>
                  ) : null
                }
              />
              <Area type="monotone" dataKey="cpu" stroke={sc.color} strokeWidth={2} fill="url(#sc-cpu)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-6">
          <SectionTitle title="Memory (RSS) Over Time" subtitle="MB — visible drops indicate reclamation events" />
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={pts} margin={{ top: 5, right: 8, bottom: 0, left: -4 }}>
              <defs>
                <linearGradient id="sc-rss" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={sc.color} stopOpacity={0.22} />
                  <stop offset="95%" stopColor={sc.color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
              <XAxis dataKey="second" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}s`} interval={Math.floor(pts.length / 6)} />
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}MB`} width={46} />
              <Tooltip
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <div className="bg-white/95 rounded-2xl shadow-xl border border-gray-100 p-3 text-xs">
                      <p className="text-gray-400 mb-1">T + {label}s</p>
                      <p className="font-bold" style={{ color: sc.color }}>RSS: {Number(payload[0]?.value)} MB</p>
                    </div>
                  ) : null
                }
              />
              <Area type="monotone" dataKey="rss" stroke={sc.color} strokeWidth={2} fill="url(#sc-rss)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Thread count + VSZ ─────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-5">
        <div className="card p-6">
          <SectionTitle title="Thread Count Over Time" subtitle="Step chart — launch pool draining to stable count" />
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={pts} margin={{ top: 5, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
              <XAxis dataKey="second" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}s`} interval={Math.floor(pts.length / 6)} />
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} allowDecimals={false} width={28} domain={[3, 13]} />
              <Tooltip
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <div className="bg-white/95 rounded-2xl shadow-xl border border-gray-100 p-3 text-xs">
                      <p className="text-gray-400 mb-1">T + {label}s</p>
                      <p className="font-bold" style={{ color: sc.color }}>Threads: {payload[0]?.value}</p>
                    </div>
                  ) : null
                }
              />
              <Line type="stepAfter" dataKey="threads" stroke={sc.color} strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-6">
          <SectionTitle title="Thread Count — All Scenarios" subtitle="Comparative view of thread lifecycle" />
          <div className="flex gap-5 mb-3">
            {SCENARIO_NAMES.map((n) => (
              <span key={n} className="flex items-center gap-1.5 text-xs text-gray-500">
                <span className="w-2 h-2 rounded-full" style={{ background: SCENARIOS[n].color }} />{n}
              </span>
            ))}
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={mergedThreads} margin={{ top: 5, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
              <XAxis dataKey="second" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}s`} interval={50} />
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} allowDecimals={false} width={28} domain={[3, 13]} />
              <Tooltip content={<CustomTooltip />} />
              {SCENARIO_NAMES.map((n) => (
                <Line key={n} type="stepAfter" dataKey={n} stroke={SCENARIOS[n].color} strokeWidth={n === name ? 3 : 1.5} dot={false} connectNulls strokeOpacity={n === name ? 1 : 0.4} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Memory reclamation detail ──────────────────────────────── */}
      <div className="grid grid-cols-[1fr_320px] gap-5">
        <div className="card p-6">
          <SectionTitle title="Memory Reclamation Events" subtitle="Each significant drop (≥ 3 MB) in RSS plotted over the session" />
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={pts} margin={{ top: 5, right: 8, bottom: 0, left: -4 }}>
              <defs>
                <linearGradient id="sc-rss2" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={sc.color} stopOpacity={0.15} />
                  <stop offset="95%" stopColor={sc.color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f5" vertical={false} />
              <XAxis dataKey="second" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}s`} interval={Math.floor(pts.length / 8)} />
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}MB`} width={46} />
              <Tooltip
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <div className="bg-white/95 rounded-2xl shadow-xl border border-gray-100 p-3 text-xs">
                      <p className="text-gray-400 mb-1">T + {label}s</p>
                      <p className="font-bold" style={{ color: sc.color }}>RSS: {Number(payload[0]?.value)} MB</p>
                    </div>
                  ) : null
                }
              />
              <Area type="monotone" dataKey="rss" stroke={sc.color} strokeWidth={2} fill="url(#sc-rss2)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Memory summary */}
        <div className="card p-6">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">Memory Summary</p>
          <div className="space-y-3">
            {[
              { label: 'Session start RSS', value: `${stats.startRss} MB`, bar: 100 },
              { label: 'Peak RSS', value: `${stats.peakRss} MB`, bar: (stats.peakRss / stats.startRss) * 100 },
              { label: 'Session end RSS', value: `${stats.endRss} MB`, bar: (stats.endRss / stats.startRss) * 100 },
              { label: 'Total reclaimed', value: `${stats.rssReduction} MB`, bar: stats.rssReductionPct },
            ].map(({ label, value, bar }) => (
              <div key={label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-gray-500">{label}</span>
                  <span className="font-bold text-gray-800">{value}</span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, bar)}%`, background: sc.color }} />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 pt-4 border-t border-gray-100">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Thread lifecycle</p>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold" style={{ color: sc.color }}>{stats.peakThreads}</span>
              <div className="flex-1">
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${(stats.finalThreads / stats.peakThreads) * 100}%`, background: sc.color }} />
                </div>
              </div>
              <span className="text-2xl font-bold text-gray-300">{stats.finalThreads}</span>
            </div>
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>At launch</span>
              <span>Stabilised</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── User flow card ─────────────────────────────────────────── */}
      <div className="card p-6">
        <SectionTitle title="User Flow" subtitle={`Steps executed during the ${stats.duration}s profiling session`} />
        <div className="grid grid-cols-4 gap-3">
          {sc.userFlow.map((step, i) => (
            <div key={i} className="rounded-2xl p-4" style={{ background: sc.bgColor }}>
              <div
                className="w-7 h-7 rounded-xl flex items-center justify-center text-white font-bold text-xs mb-2"
                style={{ background: sc.color }}
              >
                {i + 1}
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">{step}</p>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}

// ─── Loading ──────────────────────────────────────────────────────────────────

function LoadingScreen() {
  return (
    <div className="flex items-center justify-center h-[60vh]">
      <div className="text-center">
        <div className="w-12 h-12 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin mx-auto mb-4" />
        <p className="text-gray-500 font-medium">Loading scenario data…</p>
      </div>
    </div>
  );
}

// ─── Root component ───────────────────────────────────────────────────────────

export default function Dashboard() {
  const [data, setData] = useState<AllData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('overview');

  useEffect(() => {
    Promise.all([
      fetch('/budget.csv').then((r) => r.text()),
      fetch('/insights.csv').then((r) => r.text()),
      fetch('/log.csv').then((r) => r.text()),
    ]).then(([b, i, l]) => {
      setData({ budget: parseCSV(b), insights: parseCSV(i), log: parseCSV(l) });
      setLoading(false);
    });
  }, []);

  const stats = useMemo(() => {
    if (!data) return null;
    return {
      Insights: computeStats(data.insights, 'Insights', 'Scenario 1', 233),
      Log: computeStats(data.log, 'Log', 'Scenario 2', 299),
      Budget: computeStats(data.budget, 'Budget', 'Scenario 3', 291),
    };
  }, [data]);

  const pts: Record<ScenarioName, DataPoint[]> = useMemo(
    () => ({
      Insights: data?.insights ?? [],
      Log: data?.log ?? [],
      Budget: data?.budget ?? [],
    }),
    [data],
  );

  return (
    <div className="min-h-screen">
      <Header activeTab={tab} onTabChange={setTab} />
      <main className="max-w-[1400px] mx-auto px-6 py-8">
        {loading || !data || !stats ? (
          <LoadingScreen />
        ) : tab === 'overview' ? (
          <OverviewPage stats={stats} data={data} />
        ) : (
          <ScenarioPage
            name={tab}
            pts={pts[tab]}
            stats={stats[tab]}
            data={data}
          />
        )}
      </main>
    </div>
  );
}
