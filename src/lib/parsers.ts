import * as XLSX from 'xlsx';
import type { BenchmarkResult, BenchmarkTool, MetricCategory, MetricDirection } from '../types.ts';
import { normalizeDirection } from './calculations.ts';

export const BENCHMARK_TOOLS: BenchmarkTool[] = [
  'CrystalDiskMark',
  'PCMark 10',
  'IOzone',
  'FIO',
  'AS SSD',
  'ATTO',
  'DiskSpd',
  'Iometer',
  'Custom',
];

export const CANONICAL_FIELDS: { key: string; label: string; required?: boolean }[] = [
  { key: 'workload_name', label: 'Workload / Job Name' },
  { key: 'parameter_name', label: 'Parameter / Metric', required: true },
  { key: 'value', label: 'Measured Value', required: true },
  { key: 'unit', label: 'Unit' },
  { key: 'direction', label: 'Direction (higher/lower)' },
  { key: 'metric_category', label: 'Metric Category' },
  { key: 'temperature_c', label: 'Temperature (°C)' },
  { key: 'power_w', label: 'Power (W)' },
  { key: 'drive_fill_pct', label: 'Drive Fill (%)' },
  { key: 'preconditioned', label: 'Preconditioned (true/false)' },
  { key: 'pcie_link_speed', label: 'PCIe Speed (Gen4/Gen5)' },
  { key: 'pcie_link_width', label: 'PCIe Width (x4)' },
  { key: 'host_power_plan', label: 'Host Power Plan' },
  { key: 'run_index', label: 'Run Index' },
  { key: 'test_date', label: 'Test Date' },
];

const TOOL_SIGNATURES: Record<Exclude<BenchmarkTool, 'Custom'>, string[]> = {
  CrystalDiskMark: ['seq1mq8t1', 'seq1mq1t1', 'rnd4kq32t1', 'rnd4kq1t1', 'cdm', 'crystaldiskmark'],
  'PCMark 10': ['pcmark', 'storage score', 'average access time', 'full system drive'],
  IOzone: ['iozone', 'kbytes', 'reclen', 'random read', 'random write', 'reread', 'rewrite'],
  FIO: ['fio', 'jobname', 'read_bw', 'write_bw', 'read_iops', 'write_iops', 'clat_p99', 'slat'],
  'AS SSD': ['as ssd', '4k-64thrd', 'acc.time', 'score_read', 'score_write', 'overall score'],
  ATTO: ['atto', 'transfer size', 'io size', 'write (mb/s)', 'read (mb/s)'],
  DiskSpd: ['diskspd', 'bytes/s', 'i/os', 'totalio', 'avg latency', '99th percentile'],
  Iometer: ['iometer', 'access specification', 'i/os per second', 'mbps', 'max response'],
};

export function simpleHash(input: string): string {
  // Deterministic 64-bit hex fingerprint (browser-sync compatible, zero external deps)
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function computeRowFingerprint(
  projectId: string,
  firmwareId: string,
  tool: string,
  workload: string,
  param: string,
  value: number,
  runIndex: number,
  testDate: string,
): string {
  const payload = [
    projectId,
    firmwareId,
    tool.trim().toLowerCase(),
    workload.trim().toLowerCase(),
    param.trim().toLowerCase(),
    value.toFixed(6),
    String(runIndex),
    testDate.trim(),
  ].join('|');
  return simpleHash(payload);
}

export function detectToolFormat(
  headers: string[],
  filename = '',
  sampleRows: Record<string, unknown>[] = [],
): { tool: BenchmarkTool; confidence: number } {
  const haystackParts = [headers.join(' '), filename];
  for (const r of sampleRows.slice(0, 5)) {
    haystackParts.push(Object.values(r).map((v) => String(v ?? '')).join(' '));
  }
  const haystack = haystackParts.join(' ').toLowerCase();

  let bestTool: BenchmarkTool = 'Custom';
  let bestScore = 0;

  for (const [tool, tokens] of Object.entries(TOOL_SIGNATURES) as [
    Exclude<BenchmarkTool, 'Custom'>,
    string[],
  ][]) {
    let score = tokens.reduce((acc, tok) => acc + (haystack.includes(tok) ? 1 : 0), 0);
    if (filename.toLowerCase().includes(tool.toLowerCase().replace(/\s+/g, ''))) {
      score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestTool = tool;
    }
  }
  const confidence = bestScore > 0 ? Math.min(0.99, Number((0.46 + bestScore * 0.13).toFixed(2))) : 0.25;
  return { tool: bestTool, confidence };
}

export function inferColumnMap(headers: string[]): Record<string, string | null> {
  const norm = headers.map((orig) => ({
    orig,
    key: orig.toLowerCase().replace(/[^a-z0-9]/g, ''),
  }));

  const pick = (candidates: string[]): string | null => {
    for (const c of candidates) {
      const exact = norm.find((h) => h.key === c);
      if (exact) return exact.orig;
    }
    for (const h of norm) {
      if (candidates.some((c) => h.key.includes(c))) return h.orig;
    }
    return null;
  };

  return {
    workload_name: pick(['workloadname', 'workload', 'jobname', 'accessspecification', 'test', 'profile', 'transfersize', 'iosize']),
    parameter_name: pick(['parametername', 'parameter', 'metric', 'measure', 'name']),
    value: pick(['value', 'result', 'score', 'throughput', 'bandwidth', 'iops', 'latency', 'mbps']),
    unit: pick(['unit', 'units']),
    direction: pick(['direction', 'better', 'optimization']),
    metric_category: pick(['metriccategory', 'category', 'type']),
    temperature_c: pick(['temperaturec', 'temperature', 'tempc', 'temp']),
    power_w: pick(['powerw', 'power', 'watts', 'watt']),
    drive_fill_pct: pick(['drivefillpct', 'drivefill', 'fillpct', 'fill']),
    preconditioned: pick(['preconditioned', 'precondition', 'steadystate']),
    pcie_link_speed: pick(['pcielinkspeed', 'pciespeed', 'pciegen']),
    pcie_link_width: pick(['pcielinkwidth', 'pciewidth', 'lanes']),
    host_power_plan: pick(['hostpowerplan', 'powerplan', 'governor']),
    run_index: pick(['runindex', 'run', 'iteration', 'repeat']),
    test_date: pick(['testdate', 'date', 'timestamp']),
  };
}

export async function parseUploadedFile(
  file: File,
): Promise<{ headers: string[]; rows: Record<string, unknown>[]; fileHash: string }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let sampleStr = `${file.name}|${bytes.length}|`;
  const stride = Math.max(1, Math.floor(bytes.length / 256));
  for (let i = 0; i < bytes.length; i += stride) {
    sampleStr += bytes[i].toString(16);
  }
  const fileHash = simpleHash(sampleStr);

  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const headers = rawRows.length > 0 ? Object.keys(rawRows[0]).map((h) => h.trim()) : [];
  const rows = rawRows.map((row) => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      clean[k.trim()] = v;
    }
    return clean;
  });

  return { headers, rows, fileHash };
}

function parseNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const cleaned = String(v).replace(/,/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseBool(v: unknown): boolean | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (['true', '1', 'yes', 'y'].includes(s)) return true;
  if (['false', '0', 'no', 'n'].includes(s)) return false;
  return null;
}

function inferCategory(param: string, unit: string, explicit: string): MetricCategory {
  const valid: MetricCategory[] = ['throughput', 'iops', 'latency', 'score', 'temperature', 'power', 'custom'];
  const e = explicit.trim().toLowerCase() as MetricCategory;
  if (valid.includes(e)) return e;
  const token = `${param} ${unit}`.toLowerCase();
  if (token.includes('iops')) return 'iops';
  if (['lat', 'us', 'µs', 'ms', 'p99', 'access time'].some((k) => token.includes(k))) return 'latency';
  if (token.includes('score')) return 'score';
  if (['temp', '°c', 'celsius'].some((k) => token.includes(k))) return 'temperature';
  if (['power', 'watt'].some((k) => token.includes(k))) return 'power';
  return 'throughput';
}

export function normalizeImportRows(params: {
  rawRows: Record<string, unknown>[];
  columnMap: Record<string, string | null>;
  projectId: string;
  firmwareId: string;
  variantId: string | null;
  hostId: string | null;
  toolName: BenchmarkTool;
  existingFingerprints: Set<string>;
  batchId: string;
}): {
  validResults: BenchmarkResult[];
  errors: { row: number; error: string }[];
  duplicateCount: number;
} {
  const seen = new Set(params.existingFingerprints);
  const validResults: BenchmarkResult[] = [];
  const errors: { row: number; error: string }[] = [];
  let duplicateCount = 0;

  const today = new Date().toISOString().slice(0, 10);

  params.rawRows.forEach((raw, i) => {
    const get = (field: string) => {
      const col = params.columnMap[field];
      return col ? raw[col] : undefined;
    };

    const paramName = String(get('parameter_name') ?? '').trim();
    const rawValue = get('value');
    const value = parseNum(rawValue);

    if (!paramName) {
      errors.push({ row: i + 1, error: 'Missing parameter / metric name.' });
      return;
    }
    if (value === null) {
      errors.push({ row: i + 1, error: `Invalid numeric value "${String(rawValue ?? '')}" for "${paramName}".` });
      return;
    }

    const workloadName = String(get('workload_name') ?? '').trim() || 'Default Workload';
    const unit = String(get('unit') ?? '').trim() || 'unit';
    const direction: MetricDirection = normalizeDirection(
      String(get('direction') ?? '').trim() || null,
      paramName,
      unit,
    );
    const runNum = parseNum(get('run_index'));
    const runIndex = runNum && runNum >= 1 ? Math.round(runNum) : 1;
    const testDate = String(get('test_date') ?? '').trim() || today;

    const fingerprint = computeRowFingerprint(
      params.projectId,
      params.firmwareId,
      params.toolName,
      workloadName,
      paramName,
      value,
      runIndex,
      testDate,
    );

    if (seen.has(fingerprint)) {
      duplicateCount += 1;
      return;
    }
    seen.add(fingerprint);

    validResults.push({
      id: `res-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      project_id: params.projectId,
      variant_id: params.variantId,
      host_id: params.hostId,
      firmware_id: params.firmwareId,
      import_batch_id: params.batchId,
      benchmark_tool: params.toolName,
      workload_name: workloadName,
      parameter_name: paramName,
      metric_category: inferCategory(paramName, unit, String(get('metric_category') ?? '')),
      value,
      unit,
      direction,
      run_index: runIndex,
      test_date: testDate,
      temperature_c: parseNum(get('temperature_c')),
      power_w: parseNum(get('power_w')),
      drive_fill_pct: parseNum(get('drive_fill_pct')),
      preconditioned: parseBool(get('preconditioned')),
      pcie_link_speed: String(get('pcie_link_speed') ?? '').trim() || null,
      pcie_link_width: String(get('pcie_link_width') ?? '').trim() || null,
      host_power_plan: String(get('host_power_plan') ?? '').trim() || null,
      row_fingerprint: fingerprint,
    });
  });

  return { validResults, errors, duplicateCount };
}

export function buildSampleTemplateCsv(tool: BenchmarkTool): string {
  const sampleRows: Record<BenchmarkTool, Record<string, string>[]> = {
    CrystalDiskMark: [
      { workload_name: 'SEQ1MQ8T1', parameter_name: 'Read Throughput', value: '14620.5', unit: 'MB/s', direction: 'higher_is_better', metric_category: 'throughput', temperature_c: '49.1', power_w: '11.8', drive_fill_pct: '10', preconditioned: 'true', pcie_link_speed: 'Gen5', pcie_link_width: 'x4', host_power_plan: 'Performance', run_index: '1', test_date: '2026-12-28' },
      { workload_name: 'SEQ1MQ8T1', parameter_name: 'Write Throughput', value: '12410.0', unit: 'MB/s', direction: 'higher_is_better', metric_category: 'throughput', temperature_c: '55.4', power_w: '14.9', drive_fill_pct: '10', preconditioned: 'true', pcie_link_speed: 'Gen5', pcie_link_width: 'x4', host_power_plan: 'Performance', run_index: '1', test_date: '2026-12-28' },
    ],
    'PCMark 10': [
      { workload_name: 'Full System Drive Benchmark', parameter_name: 'Storage Score', value: '4290', unit: 'score', direction: 'higher_is_better', metric_category: 'score', temperature_c: '45.0', power_w: '6.2', drive_fill_pct: '20', preconditioned: 'false', pcie_link_speed: 'Gen5', pcie_link_width: 'x4', host_power_plan: 'Balanced', run_index: '1', test_date: '2026-12-28' },
    ],
    IOzone: [
      { workload_name: '16GB_reclen128k', parameter_name: 'Random Read', value: '8150.2', unit: 'MB/s', direction: 'higher_is_better', metric_category: 'throughput', temperature_c: '51.2', power_w: '10.8', drive_fill_pct: '50', preconditioned: 'true', pcie_link_speed: 'Gen5', pcie_link_width: 'x4', host_power_plan: 'Performance', run_index: '1', test_date: '2026-12-28' },
    ],
    FIO: [
      { jobname: 'randread_4k_qd64', parameter_name: 'clat_p99', value: '109.4', unit: 'us', direction: 'lower_is_better', metric_category: 'latency', temperature_c: '52.8', power_w: '12.4', drive_fill_pct: '80', preconditioned: 'true', pcie_link_speed: 'Gen5', pcie_link_width: 'x4', host_power_plan: 'Performance', run_index: '1', test_date: '2026-12-28' },
    ],
    'AS SSD': [
      { workload_name: '4K-64Thrd', parameter_name: 'Overall Score', value: '11240', unit: 'score', direction: 'higher_is_better', metric_category: 'score', temperature_c: '46.5', power_w: '5.9', drive_fill_pct: '15', preconditioned: 'false', pcie_link_speed: 'Gen4', pcie_link_width: 'x4', host_power_plan: 'High Performance', run_index: '1', test_date: '2026-12-28' },
    ],
    ATTO: [
      { workload_name: 'IO Size 64KB', parameter_name: 'Read Throughput', value: '7025.0', unit: 'MB/s', direction: 'higher_is_better', metric_category: 'throughput', temperature_c: '47.0', power_w: '7.4', drive_fill_pct: '10', preconditioned: 'false', pcie_link_speed: 'Gen4', pcie_link_width: 'x4', host_power_plan: 'High Performance', run_index: '1', test_date: '2026-12-28' },
    ],
    DiskSpd: [
      { workload_name: '4k_70r_30w_qd32', parameter_name: 'Avg Latency', value: '0.165', unit: 'ms', direction: 'lower_is_better', metric_category: 'latency', temperature_c: '54.1', power_w: '13.1', drive_fill_pct: '80', preconditioned: 'true', pcie_link_speed: 'Gen5', pcie_link_width: 'x4', host_power_plan: 'Performance', run_index: '1', test_date: '2026-12-28' },
    ],
    Iometer: [
      { workload_name: 'OLTP_8k_67r', parameter_name: 'I/Os per Second', value: '442500', unit: 'IOPS', direction: 'higher_is_better', metric_category: 'iops', temperature_c: '56.9', power_w: '15.2', drive_fill_pct: '80', preconditioned: 'true', pcie_link_speed: 'Gen5', pcie_link_width: 'x4', host_power_plan: 'Performance', run_index: '1', test_date: '2026-12-28' },
    ],
    Custom: [
      { workload_name: 'Sustained_Seq_Write', parameter_name: 'Steady State BW', value: '3410.0', unit: 'MB/s', direction: 'higher_is_better', metric_category: 'throughput', temperature_c: '60.5', power_w: '16.1', drive_fill_pct: '100', preconditioned: 'true', pcie_link_speed: 'Gen5', pcie_link_width: 'x4', host_power_plan: 'Performance', run_index: '1', test_date: '2026-12-28' },
    ],
  };

  const rows = sampleRows[tool];
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => r[h]).join(',')),
  ];
  return lines.join('\n');
}

export function triggerTextDownload(content: string, filename: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
