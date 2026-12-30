export type Role = 'admin' | 'engineer' | 'reviewer' | 'viewer';

export type MetricDirection = 'higher_is_better' | 'lower_is_better';

export type MetricCategory =
  | 'throughput'
  | 'iops'
  | 'latency'
  | 'score'
  | 'temperature'
  | 'power'
  | 'custom';

export type ComparisonStatus = 'pass' | 'improved' | 'warning' | 'fail' | 'missing';

export type BenchmarkTool =
  | 'CrystalDiskMark'
  | 'PCMark 10'
  | 'IOzone'
  | 'FIO'
  | 'AS SSD'
  | 'ATTO'
  | 'DiskSpd'
  | 'Iometer'
  | 'Custom';

export interface UserAccount {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  sso_subject?: string;
  is_active: boolean;
  project_ids: string[]; // empty = all projects (or admin)
}

export interface SSDVariant {
  id: string;
  project_id: string;
  model_name: string;
  capacity_gb: number;
  interface: string;
  form_factor: string;
  nand_type: string;
  controller: string;
  power_profile: string;
  notes?: string;
}

export interface HostSystem {
  id: string;
  name: string;
  cpu: string;
  chipset: string;
  memory: string;
  os_version: string;
  kernel: string;
  nvme_driver: string;
  pcie_slot: string;
  bios_version: string;
  power_plan: string;
  cooling_profile: string;
}

export interface FirmwareVersion {
  id: string;
  project_id: string;
  version: string;
  role: 'baseline' | 'previous' | 'current' | 'history';
  release_date: string;
  changelog: string;
  is_approved: boolean;
  approved_by?: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  description: string;
  status: 'active' | 'archived';
  owner_name: string;
  created_at: string;
  updated_at: string;
}

export interface ThresholdRule {
  id: string;
  project_id: string | null;
  benchmark_tool: string; // '*' for any
  parameter_name: string; // '*' for any
  direction: MetricDirection;
  warn_pct: number;
  fail_pct: number;
  min_repeat_runs: number;
  notes?: string;
}

export interface MappingTemplate {
  id: string;
  name: string;
  tool_name: BenchmarkTool;
  column_map: Record<string, string | null>;
  created_by: string;
  created_at: string;
}

export interface ImportBatch {
  id: string;
  project_id: string;
  filename: string;
  tool_name: BenchmarkTool;
  file_hash: string;
  row_count: number;
  duplicate_count: number;
  error_count: number;
  status: 'completed' | 'partial' | 'failed';
  imported_by: string;
  created_at: string;
}

export interface BenchmarkResult {
  id: string;
  project_id: string;
  variant_id: string | null;
  host_id: string | null;
  firmware_id: string;
  import_batch_id?: string | null;
  benchmark_tool: BenchmarkTool;
  workload_name: string;
  parameter_name: string;
  metric_category: MetricCategory;
  value: number;
  unit: string;
  direction: MetricDirection;
  run_index: number;
  test_date: string;
  temperature_c: number | null;
  power_w: number | null;
  drive_fill_pct: number | null;
  preconditioned: boolean | null;
  pcie_link_speed: string | null;
  pcie_link_width: string | null;
  host_power_plan: string | null;
  row_fingerprint: string;
}

export interface AggregatedMeasurement {
  mean: number;
  min: number;
  max: number;
  median: number;
  cv_pct: number | null;
  run_count: number;
  unit: string;
  direction: MetricDirection;
  metric_category: MetricCategory;
  variant_id: string | null;
  host_id: string | null;
  pcie_link_speed: string | null;
  pcie_link_width: string | null;
  host_power_plan: string | null;
  preconditioned: boolean | null;
  temperature_c: number | null;
  power_w: number | null;
  drive_fill_pct: number | null;
  latest_test_date: string;
}

export interface ComparisonRow {
  key: string;
  benchmark_tool: BenchmarkTool;
  workload_name: string;
  parameter_name: string;
  metric_category: MetricCategory;
  unit: string;
  direction: MetricDirection;
  warn_pct: number;
  fail_pct: number;
  min_repeat_runs: number;
  baseline: AggregatedMeasurement | null;
  previous: AggregatedMeasurement | null;
  current: AggregatedMeasurement | null;
  delta_vs_baseline_pct: number | null;
  delta_vs_previous_pct: number | null;
  health_vs_baseline_pct: number | null;
  health_vs_previous_pct: number | null;
  status_vs_baseline: ComparisonStatus;
  status_vs_previous: ComparisonStatus;
  primary_status: ComparisonStatus;
  config_mismatches: string[];
  temp_delta_c: number | null;
  power_delta_w: number | null;
}

export interface ComparisonResult {
  rows: ComparisonRow[];
  summary: {
    total_metrics: number;
    evaluated_metrics: number;
    coverage_pct: number;
    pass_count: number;
    improved_count: number;
    warning_count: number;
    fail_count: number;
    missing_count: number;
    mismatched_count: number;
  };
  top_degradations: ComparisonRow[];
  top_improvements: ComparisonRow[];
}

export interface AnalysisFinding {
  id: string;
  severity: 'fail' | 'warning';
  benchmark_tool: BenchmarkTool;
  workload_name: string;
  parameter_name: string;
  direction: MetricDirection;
  unit: string;
  baseline_value: number | null;
  previous_value: number | null;
  current_value: number | null;
  delta_vs_baseline_pct: number | null;
  delta_vs_previous_pct: number | null;
  health_vs_baseline_pct: number | null;
  evidence: string[];
  missing_measurements: string[];
  possible_causes: string[];
  investigation_steps: string[];
  recommended_retests: string[];
}

export interface AnalysisReport {
  gate_recommendation: string;
  gate_level: 'hold' | 'review' | 'ready';
  findings: AnalysisFinding[];
  missing_telemetry_count: number;
  summary_markdown: string;
}

export interface AnalysisSummaryDoc {
  id: string;
  project_id: string;
  baseline_fw_id: string;
  previous_fw_id: string;
  current_fw_id: string;
  title: string;
  body_markdown: string;
  status: 'draft' | 'reviewed' | 'approved';
  authored_by: string;
  updated_at: string;
}

export interface RetestTicket {
  id: string;
  project_id: string;
  firmware_id: string;
  benchmark_tool: BenchmarkTool;
  workload_name: string;
  parameter_name: string;
  reason: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'in_progress' | 'completed' | 'waived';
  assignee: string;
  evidence_notes: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  user_email: string;
  action: string;
  resource_type: string;
  resource_id: string;
  project_id?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AppDatabase {
  projects: Project[];
  variants: SSDVariant[];
  hosts: HostSystem[];
  firmwares: FirmwareVersion[];
  thresholds: ThresholdRule[];
  mappingTemplates: MappingTemplate[];
  importBatches: ImportBatch[];
  results: BenchmarkResult[];
  summaries: AnalysisSummaryDoc[];
  retests: RetestTicket[];
  users: UserAccount[];
  auditLogs: AuditLogEntry[];
}

export type ActiveTab =
  | 'dashboard'
  | 'comparison'
  | 'analysis'
  | 'import'
  | 'projects'
  | 'reports'
  | 'admin';
