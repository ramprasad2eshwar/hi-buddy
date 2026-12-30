import type {
  AppDatabase,
  BenchmarkResult,
  BenchmarkTool,
  MetricCategory,
  MetricDirection,
} from '../types.ts';
import { computeRowFingerprint } from './parsers.ts';

interface MetricSpec {
  tool: BenchmarkTool;
  workload: string;
  param: string;
  category: MetricCategory;
  unit: string;
  direction: MetricDirection;
  vals: number[]; // one per firmware (base, prev, curr, ...)
  temps: (number | null)[];
  powers: (number | null)[];
  fills: number[];
  precond: boolean[];
  pcieSpeed?: string[];
  pcieWidth?: string[];
  powerPlan?: string[];
  hostIds?: string[];
  spread?: number; // fraction for repeatability runs
}

function buildRowsForProject(
  projectId: string,
  variantId: string,
  defaultHostId: string,
  fwIds: string[],
  fwDates: string[],
  specs: MetricSpec[],
): BenchmarkResult[] {
  const out: BenchmarkResult[] = [];
  let seq = 1;

  for (const sp of specs) {
    for (let fi = 0; fi < fwIds.length; fi++) {
      const valCenter = sp.vals[fi];
      if (valCenter === undefined) continue;
      const spread = sp.spread ?? 0.008;
      const runFactors = fi === fwIds.length - 1 && sp.spread && sp.spread > 0.04
        ? [1 - spread, 1.0, 1 + spread * 1.1]
        : [1 - spread * 0.6, 1.0, 1 + spread * 0.5];

      for (let ri = 0; ri < runFactors.length; ri++) {
        const value = Number((valCenter * runFactors[ri]).toFixed(3));
        const runIndex = ri + 1;
        const fp = computeRowFingerprint(
          projectId,
          fwIds[fi],
          sp.tool,
          sp.workload,
          sp.param,
          value,
          runIndex,
          fwDates[fi],
        );

        out.push({
          id: `seed-${projectId}-${seq++}`,
          project_id: projectId,
          variant_id: variantId,
          host_id: sp.hostIds?.[fi] ?? defaultHostId,
          firmware_id: fwIds[fi],
          import_batch_id: `batch-seed-${projectId}`,
          benchmark_tool: sp.tool,
          workload_name: sp.workload,
          parameter_name: sp.param,
          metric_category: sp.category,
          value,
          unit: sp.unit,
          direction: sp.direction,
          run_index: runIndex,
          test_date: fwDates[fi],
          temperature_c: sp.temps[fi] ?? null,
          power_w: sp.powers[fi] ?? null,
          drive_fill_pct: sp.fills[fi] ?? 10,
          preconditioned: sp.precond[fi] ?? false,
          pcie_link_speed: sp.pcieSpeed?.[fi] ?? 'Gen5',
          pcie_link_width: sp.pcieWidth?.[fi] ?? 'x4',
          host_power_plan: sp.powerPlan?.[fi] ?? 'Performance',
          row_fingerprint: fp,
        });
      }
    }
  }
  return out;
}

export function createInitialSeedDatabase(): AppDatabase {
  // Hosts
  const hosts = [
    {
      id: 'host-g5-01',
      name: 'Lab-Bench-G5-01',
      cpu: 'AMD EPYC 9354P 32-Core',
      chipset: 'SP5 Genoa',
      memory: '128GB DDR5-4800 ECC',
      os_version: 'Ubuntu 24.04 LTS',
      kernel: '6.8.0-49-generic',
      nvme_driver: 'nvme 2.0 in-kernel',
      pcie_slot: 'CPU Direct PCIe Gen5 x4',
      bios_version: 'v3.14',
      power_plan: 'Performance',
      cooling_profile: 'Controlled 25°C Lab Airflow (120 LFM)',
    },
    {
      id: 'host-g5-02',
      name: 'Lab-Bench-G5-02 (Chamber)',
      cpu: 'Intel Xeon Gold 6430',
      chipset: 'C741 Eagle Stream',
      memory: '128GB DDR5-4800 ECC',
      os_version: 'Ubuntu 24.04 LTS',
      kernel: '6.8.0-49-generic',
      nvme_driver: 'nvme 2.0 in-kernel',
      pcie_slot: 'Slot 2 PCIe Gen5 x4',
      bios_version: 'v2.08',
      power_plan: 'Performance',
      cooling_profile: 'Thermal Chamber 40°C Ambient',
    },
    {
      id: 'host-g4-01',
      name: 'Client-Rig-G4-01',
      cpu: 'Intel Core Ultra 9 285K',
      chipset: 'Z890',
      memory: '64GB DDR5-6000',
      os_version: 'Windows 11 Pro 24H2',
      kernel: 'NT 10.0.26100',
      nvme_driver: 'stornvme.sys 10.0',
      pcie_slot: 'M2_1 CPU Direct Gen4 x4',
      bios_version: '1.22',
      power_plan: 'High Performance',
      cooling_profile: 'Passive Heatsink 23°C Ambient',
    },
    {
      id: 'host-ind-01',
      name: 'Edge-Node-IND-01',
      cpu: 'AMD Ryzen Embedded V3C48',
      chipset: 'SoC',
      memory: '32GB DDR5-4800 ECC',
      os_version: 'Debian 12 LTS',
      kernel: '6.1.112',
      nvme_driver: 'nvme in-kernel',
      pcie_slot: 'M.2 Key-M Gen4 x4',
      bios_version: 'v1.09',
      power_plan: 'Balanced',
      cooling_profile: 'Conduction-Cooled 35°C Case',
    },
  ];

  // Projects
  const projects = [
    {
      id: 'proj-apex-g5',
      name: 'Apex Gen5 E3.S Enterprise',
      code: 'APX-G5-E3S',
      description:
        'Flagship PCIe Gen5 x4 NVMe 2.0 enterprise E3.S SSD validation program covering steady-state FIO, CrystalDiskMark, DiskSpd, Iometer, IOzone, and PCMark 10 telemetry.',
      status: 'active' as const,
      owner_name: 'Elena Vance',
      created_at: '2026-08-14T08:00:00Z',
      updated_at: '2026-12-28T16:40:00Z',
    },
    {
      id: 'proj-nova-g4',
      name: 'Nova Gen4 M.2 Client',
      code: 'NVA-G4-M2',
      description:
        'Low-power client M.2 2280 Gen4 NVMe validation tracking PCMark 10, AS SSD, ATTO, and CrystalDiskMark responsiveness across HMB and APST firmware tuning.',
      status: 'active' as const,
      owner_name: 'Marcus Chen',
      created_at: '2026-09-02T09:15:00Z',
      updated_at: '2026-12-25T11:20:00Z',
    },
    {
      id: 'proj-vec-ind',
      name: 'Vector Industrial NVMe',
      code: 'VEC-IND-G4',
      description:
        'Extended-temperature (-40°C to +85°C) industrial SSD qualification with power-loss protection and sustained write QoS verification.',
      status: 'active' as const,
      owner_name: 'Priya Nair',
      created_at: '2026-07-10T07:30:00Z',
      updated_at: '2026-12-20T14:00:00Z',
    },
  ];

  // Variants
  const variants = [
    {
      id: 'var-apx-7680',
      project_id: 'proj-apex-g5',
      model_name: 'APX500-E3S-7680',
      capacity_gb: 7680,
      interface: 'PCIe Gen5 x4 NVMe 2.0',
      form_factor: 'E3.S 1T',
      nand_type: 'BiCS8 3D TLC',
      controller: 'Titan-G5-16ch',
      power_profile: '25W Active',
      notes: '1 DWPD enterprise SKU with dual-port support',
    },
    {
      id: 'var-apx-3840',
      project_id: 'proj-apex-g5',
      model_name: 'APX500-E3S-3840',
      capacity_gb: 3840,
      interface: 'PCIe Gen5 x4 NVMe 2.0',
      form_factor: 'E3.S 1T',
      nand_type: 'BiCS8 3D TLC',
      controller: 'Titan-G5-16ch',
      power_profile: '22W Active',
      notes: 'Half-capacity die-interleaved SKU',
    },
    {
      id: 'var-nva-2048',
      project_id: 'proj-nova-g4',
      model_name: 'NVA400-M2-2048',
      capacity_gb: 2048,
      interface: 'PCIe Gen4 x4 NVMe 1.4',
      form_factor: 'M.2 2280',
      nand_type: '3D TLC 232L',
      controller: 'Pulse-G4-8ch',
      power_profile: '6.8W Active',
      notes: 'DRAM-less with 64MB Host Memory Buffer',
    },
    {
      id: 'var-vec-1024',
      project_id: 'proj-vec-ind',
      model_name: 'VEC420-IND-1024',
      capacity_gb: 1024,
      interface: 'PCIe Gen4 x4 NVMe 1.4',
      form_factor: 'M.2 2280',
      nand_type: 'pSLC / 3D TLC',
      controller: 'Aegis-IND-4ch',
      power_profile: '5.5W Active',
      notes: 'Wide-temp rated with tantalum PLP capacitors',
    },
  ];

  // Firmwares
  const firmwares = [
    { id: 'fw-apx-510', project_id: 'proj-apex-g5', version: 'FW-5.1.0-GA', role: 'history' as const, release_date: '2026-09-04', changelog: 'Initial Gen5 qualification build.', is_approved: true, approved_by: 'Priya Nair' },
    { id: 'fw-apx-520', project_id: 'proj-apex-g5', version: 'FW-5.2.0-GA', role: 'baseline' as const, release_date: '2026-10-12', changelog: 'Approved GA baseline. Tuned read-ahead queue and PLP capacitor health check.', is_approved: true, approved_by: 'Priya Nair' },
    { id: 'fw-apx-531', project_id: 'proj-apex-g5', version: 'FW-5.3.1-RC2', role: 'previous' as const, release_date: '2026-11-28', changelog: 'Optimized SLC folding heuristics and NVMe Submission Queue arbitration.', is_approved: false },
    { id: 'fw-apx-540', project_id: 'proj-apex-g5', version: 'FW-5.4.0-RC1', role: 'current' as const, release_date: '2026-12-24', changelog: 'Updated FTL wear-leveling, thermal trip curve (68°C soft step), and async event reporting.', is_approved: false },

    { id: 'fw-nva-280', project_id: 'proj-nova-g4', version: 'FW-2.8.0-GA', role: 'baseline' as const, release_date: '2026-09-30', changelog: 'Approved client baseline firmware.', is_approved: true, approved_by: 'Priya Nair' },
    { id: 'fw-nva-290', project_id: 'proj-nova-g4', version: 'FW-2.9.0-BETA', role: 'previous' as const, release_date: '2026-11-18', changelog: 'APST idle-state transition latency tuning.', is_approved: false },
    { id: 'fw-nva-294', project_id: 'proj-nova-g4', version: 'FW-2.9.4-RC1', role: 'current' as const, release_date: '2026-12-22', changelog: 'Revised HMB prefetch table and thermal fanless throttling curve.', is_approved: false },

    { id: 'fw-vec-140', project_id: 'proj-vec-ind', version: 'FW-1.4.0-GA', role: 'baseline' as const, release_date: '2026-08-22', changelog: 'Industrial qualified baseline.', is_approved: true, approved_by: 'Elena Vance' },
    { id: 'fw-vec-150', project_id: 'proj-vec-ind', version: 'FW-1.5.0-RC1', role: 'previous' as const, release_date: '2026-11-05', changelog: 'Enhanced NAND read-retry table for cold boot.', is_approved: false },
    { id: 'fw-vec-152', project_id: 'proj-vec-ind', version: 'FW-1.5.2-RC2', role: 'current' as const, release_date: '2026-12-18', changelog: 'Updated power-loss flush ordering and SMART telemetry refresh rate.', is_approved: false },
  ];

  // Threshold rules
  const thresholds = [
    { id: 'th-global', project_id: null, benchmark_tool: '*', parameter_name: '*', direction: 'higher_is_better' as const, warn_pct: 3.0, fail_pct: 7.0, min_repeat_runs: 3, notes: 'Global default regression threshold' },
    { id: 'th-apx-p99', project_id: 'proj-apex-g5', benchmark_tool: 'FIO', parameter_name: 'clat_p99', direction: 'lower_is_better' as const, warn_pct: 5.0, fail_pct: 10.0, min_repeat_runs: 3, notes: 'Strict enterprise 99th-percentile latency gate' },
    { id: 'th-apx-temp', project_id: 'proj-apex-g5', benchmark_tool: 'Custom', parameter_name: 'Peak Composite Temp', direction: 'lower_is_better' as const, warn_pct: 4.0, fail_pct: 8.0, min_repeat_runs: 2, notes: 'Thermal headroom gate' },
    { id: 'th-nva-pcm', project_id: 'proj-nova-g4', benchmark_tool: 'PCMark 10', parameter_name: 'Storage Score', direction: 'higher_is_better' as const, warn_pct: 2.5, fail_pct: 6.0, min_repeat_runs: 3, notes: 'OEM client submission gate' },
  ];

  // Rich metrics for Apex Gen5 E3.S (4 firmware versions for trend curves!)
  const apexSpecs: MetricSpec[] = [
    {
      tool: 'CrystalDiskMark', workload: 'SEQ1MQ8T1', param: 'Read Throughput', category: 'throughput', unit: 'MB/s', direction: 'higher_is_better',
      vals: [13980, 14210, 14390, 14685], temps: [47.2, 48.0, 48.8, 49.6], powers: [11.2, 11.4, 11.6, 11.8], fills: [10, 10, 10, 10], precond: [false, false, false, false],
    },
    {
      tool: 'CrystalDiskMark', workload: 'SEQ1MQ8T1', param: 'Write Throughput', category: 'throughput', unit: 'MB/s', direction: 'higher_is_better',
      // Deliberate thermal regression on RC1 (+9.8°C, -9.8% BW, -1.3W)
      vals: [11980, 12180, 11940, 10985], temps: [53.2, 54.0, 56.4, 63.8], powers: [15.1, 15.4, 15.1, 14.1], fills: [10, 10, 10, 10], precond: [false, false, false, false],
    },
    {
      tool: 'CrystalDiskMark', workload: 'RND4KQ32T16', param: 'Read IOPS', category: 'iops', unit: 'IOPS', direction: 'higher_is_better',
      vals: [2360000, 2425000, 2498000, 2582000], temps: [51.0, 51.8, 52.3, 52.9], powers: [13.5, 13.7, 13.9, 14.0], fills: [10, 10, 10, 10], precond: [false, false, false, false],
    },
    {
      tool: 'CrystalDiskMark', workload: 'RND4KQ32T16', param: 'Write IOPS', category: 'iops', unit: 'IOPS', direction: 'higher_is_better',
      vals: [1920000, 1985000, 1940000, 1902000], temps: [55.0, 55.5, 56.1, 57.2], powers: [14.8, 15.0, 14.9, 14.7], fills: [10, 10, 10, 10], precond: [false, false, false, false],
    },
    {
      tool: 'FIO', workload: 'randwrite_4k_qd64', param: 'write_iops', category: 'iops', unit: 'IOPS', direction: 'higher_is_better',
      // Deliberate PCIe Gen4/host mismatch + variance on RC1
      vals: [518000, 529000, 516000, 474000], temps: [56.8, 57.2, 58.1, 64.9], powers: [18.0, 18.2, 18.0, 16.3], fills: [80, 80, 80, 90], precond: [true, true, true, true],
      pcieSpeed: ['Gen5', 'Gen5', 'Gen5', 'Gen4'], hostIds: ['host-g5-01', 'host-g5-01', 'host-g5-01', 'host-g5-02'], spread: 0.062,
    },
    {
      tool: 'FIO', workload: 'randread_4k_qd64', param: 'clat_p99', category: 'latency', unit: 'us', direction: 'lower_is_better',
      // Latency regression (higher us = worse) + missing temp on current run!
      vals: [122.4, 118.2, 115.6, 134.8], temps: [50.4, 51.0, 51.4, null], powers: [12.0, 12.1, 12.1, null], fills: [80, 80, 80, 80], precond: [true, true, true, true],
    },
    {
      tool: 'FIO', workload: 'randread_4k_qd1', param: 'clat_avg', category: 'latency', unit: 'us', direction: 'lower_is_better',
      // Lower latency improvement
      vals: [58.9, 57.2, 55.4, 53.1], temps: [44.0, 44.2, 44.1, 44.0], powers: [8.4, 8.4, 8.3, 8.2], fills: [80, 80, 80, 80], precond: [true, true, true, true],
    },
    {
      tool: 'PCMark 10', workload: 'Full System Drive', param: 'Storage Score', category: 'score', unit: 'score', direction: 'higher_is_better',
      vals: [4020, 4110, 4195, 4285], temps: [45.0, 45.2, 45.5, 45.8], powers: [7.8, 7.9, 8.0, 8.1], fills: [20, 20, 20, 20], precond: [false, false, false, false],
    },
    {
      tool: 'IOzone', workload: '16GB_reclen128k', param: 'Random Read', category: 'throughput', unit: 'MB/s', direction: 'higher_is_better',
      vals: [7650, 7820, 7930, 8145], temps: [49.0, 49.4, 49.6, 49.9], powers: [10.6, 10.7, 10.8, 10.9], fills: [50, 50, 50, 50], precond: [true, true, true, true],
    },
    {
      tool: 'DiskSpd', workload: '4k_70r_30w_qd32', param: 'Avg Latency', category: 'latency', unit: 'ms', direction: 'lower_is_better',
      vals: [0.178, 0.172, 0.168, 0.179], temps: [53.8, 54.0, 54.4, 55.1], powers: [13.2, 13.3, 13.4, 13.5], fills: [80, 80, 80, 80], precond: [true, true, true, true],
    },
    {
      tool: 'Iometer', workload: 'OLTP_8k_67r', param: 'I/Os per Second', category: 'iops', unit: 'IOPS', direction: 'higher_is_better',
      vals: [401000, 412000, 425500, 441200], temps: [55.2, 55.9, 56.3, 56.7], powers: [14.7, 14.9, 15.1, 15.3], fills: [80, 80, 80, 80], precond: [true, true, true, true],
    },
    {
      tool: 'ATTO', workload: 'IO Size 64KB', param: 'Read Throughput', category: 'throughput', unit: 'MB/s', direction: 'higher_is_better',
      vals: [13100, 13340, 13410, 13520], temps: [46.1, 46.4, 46.6, 46.8], powers: [10.2, 10.3, 10.3, 10.4], fills: [10, 10, 10, 10], precond: [false, false, false, false],
    },
    {
      tool: 'AS SSD', workload: '4K-64Thrd', param: 'Overall Score', category: 'score', unit: 'score', direction: 'higher_is_better',
      vals: [11240, 11480, 11610, 11790], temps: [48.1, 48.3, 48.6, 48.9], powers: [9.8, 9.9, 9.9, 10.0], fills: [15, 15, 15, 15], precond: [false, false, false, false],
    },
    {
      tool: 'Custom', workload: 'Sustained_128k_Write', param: 'Peak Composite Temp', category: 'temperature', unit: '°C', direction: 'lower_is_better',
      vals: [61.2, 61.8, 62.5, 65.4], temps: [61.2, 61.8, 62.5, 65.4], powers: [19.4, 19.6, 19.8, 20.3], fills: [100, 100, 100, 100], precond: [true, true, true, true],
    },
  ];

  // Nova Gen4 M.2 Client metrics
  const novaSpecs: MetricSpec[] = [
    {
      tool: 'CrystalDiskMark', workload: 'SEQ1MQ8T1', param: 'Read Throughput', category: 'throughput', unit: 'MB/s', direction: 'higher_is_better',
      vals: [7080, 7150, 7280], temps: [44.0, 44.5, 44.9], powers: [5.9, 6.0, 6.0], fills: [10, 10, 10], precond: [false, false, false], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
    {
      tool: 'CrystalDiskMark', workload: 'SEQ1MQ8T1', param: 'Write Throughput', category: 'throughput', unit: 'MB/s', direction: 'higher_is_better',
      vals: [6420, 6390, 6510], temps: [48.2, 48.0, 48.4], powers: [6.4, 6.3, 6.5], fills: [10, 10, 10], precond: [false, false, false], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
    {
      tool: 'PCMark 10', workload: 'Full System Drive', param: 'Storage Score', category: 'score', unit: 'score', direction: 'higher_is_better',
      vals: [3680, 3740, 3815], temps: [41.5, 41.8, 42.0], powers: [4.1, 4.0, 3.9], fills: [20, 20, 20], precond: [false, false, false], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
    {
      tool: 'AS SSD', workload: '4K-64Thrd', param: 'Overall Score', category: 'score', unit: 'score', direction: 'higher_is_better',
      vals: [8920, 8850, 9140], temps: [43.0, 43.2, 43.1], powers: [5.2, 5.1, 5.2], fills: [15, 15, 15], precond: [false, false, false], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
    {
      tool: 'ATTO', workload: 'IO Size 64KB', param: 'Write Throughput', category: 'throughput', unit: 'MB/s', direction: 'higher_is_better',
      vals: [6290, 6190, 5980], temps: [47.1, 47.4, 49.0], powers: [6.1, 6.0, 5.9], fills: [10, 10, 10], precond: [false, false, false], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
    {
      tool: 'Custom', workload: 'APST_Idle_PS4', param: 'Idle Power', category: 'power', unit: 'W', direction: 'lower_is_better',
      vals: [0.068, 0.062, 0.054], temps: [34.0, 33.8, 33.5], powers: [0.068, 0.062, 0.054], fills: [10, 10, 10], precond: [false, false, false], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
  ];

  // Vector Industrial NVMe metrics
  const vecSpecs: MetricSpec[] = [
    {
      tool: 'FIO', workload: 'sustained_4k_randwrite', param: 'write_iops', category: 'iops', unit: 'IOPS', direction: 'higher_is_better',
      vals: [184000, 189000, 194500], temps: [62.0, 62.4, 62.1], powers: [5.1, 5.2, 5.2], fills: [100, 100, 100], precond: [true, true, true], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
    {
      tool: 'FIO', workload: 'sustained_4k_randwrite', param: 'clat_p99', category: 'latency', unit: 'us', direction: 'lower_is_better',
      vals: [312, 298, 286], temps: [62.0, 62.4, 62.1], powers: [5.1, 5.2, 5.2], fills: [100, 100, 100], precond: [true, true, true], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
    {
      tool: 'IOzone', workload: '8GB_reclen64k', param: 'Random Write', category: 'throughput', unit: 'MB/s', direction: 'higher_is_better',
      vals: [2480, 2450, 2390], temps: [59.8, 60.2, 61.1], powers: [4.8, 4.9, 4.9], fills: [80, 80, 80], precond: [true, true, true], pcieSpeed: ['Gen4', 'Gen4', 'Gen4'],
    },
  ];

  const results: BenchmarkResult[] = [
    ...buildRowsForProject(
      'proj-apex-g5',
      'var-apx-7680',
      'host-g5-01',
      ['fw-apx-510', 'fw-apx-520', 'fw-apx-531', 'fw-apx-540'],
      ['2026-09-08', '2026-10-16', '2026-12-02', '2026-12-26'],
      apexSpecs,
    ),
    ...buildRowsForProject(
      'proj-nova-g4',
      'var-nva-2048',
      'host-g4-01',
      ['fw-nva-280', 'fw-nva-290', 'fw-nva-294'],
      ['2026-10-03', '2026-11-21', '2026-12-24'],
      novaSpecs,
    ),
    ...buildRowsForProject(
      'proj-vec-ind',
      'var-vec-1024',
      'host-ind-01',
      ['fw-vec-140', 'fw-vec-150', 'fw-vec-152'],
      ['2026-08-26', '2026-11-08', '2026-12-20'],
      vecSpecs,
    ),
  ];

  return {
    projects,
    variants,
    hosts,
    firmwares,
    thresholds,
    mappingTemplates: [
      {
        id: 'tpl-lab-thermal',
        name: 'Internal Lab Thermal CSV v2',
        tool_name: 'Custom',
        column_map: {
          workload_name: 'profile',
          parameter_name: 'metric',
          value: 'measured_val',
          unit: 'units',
          temperature_c: 'smart_temp_c',
          power_w: 'rail_power_w',
        },
        created_by: 'marcus.chen@company.internal',
        created_at: '2026-11-12T10:20:00Z',
      },
      {
        id: 'tpl-fio-summary',
        name: 'FIO Aggregated Export (CSV)',
        tool_name: 'FIO',
        column_map: {
          workload_name: 'jobname',
          parameter_name: 'parameter_name',
          value: 'value',
          unit: 'unit',
          direction: 'direction',
        },
        created_by: 'elena.vance@company.internal',
        created_at: '2026-10-28T15:05:00Z',
      },
    ],
    importBatches: [
      {
        id: 'batch-seed-proj-apex-g5',
        project_id: 'proj-apex-g5',
        filename: 'apex_g5_fw540_validation_suite.xlsx',
        tool_name: 'CrystalDiskMark',
        file_hash: '9e2a1f48b0c3771d',
        row_count: 168,
        duplicate_count: 4,
        error_count: 0,
        status: 'completed',
        imported_by: 'marcus.chen@company.internal',
        created_at: '2026-12-26T16:10:00Z',
      },
      {
        id: 'batch-seed-proj-nova-g4',
        project_id: 'proj-nova-g4',
        filename: 'nova_g4_client_suite_rc1.csv',
        tool_name: 'PCMark 10',
        file_hash: '3c4b7d91aa5e0201',
        row_count: 54,
        duplicate_count: 0,
        error_count: 0,
        status: 'completed',
        imported_by: 'marcus.chen@company.internal',
        created_at: '2026-12-24T11:45:00Z',
      },
      {
        id: 'batch-seed-proj-vec-ind',
        project_id: 'proj-vec-ind',
        filename: 'vector_ind_qos_matrix.csv',
        tool_name: 'FIO',
        file_hash: '7f11c8a9e42d6100',
        row_count: 27,
        duplicate_count: 2,
        error_count: 0,
        status: 'completed',
        imported_by: 'priya.nair@company.internal',
        created_at: '2026-12-20T09:12:00Z',
      },
    ],
    results,
    summaries: [],
    retests: [
      {
        id: 'rt-001',
        project_id: 'proj-apex-g5',
        firmware_id: 'fw-apx-540',
        benchmark_tool: 'CrystalDiskMark',
        workload_name: 'SEQ1MQ8T1',
        parameter_name: 'Write Throughput',
        reason: 'Throughput dropped -9.81% vs baseline with +9.8°C composite temperature increase and -1.3W active draw.',
        priority: 'critical',
        status: 'open',
        assignee: 'Marcus Chen',
        evidence_notes: 'Re-run with 1 Hz SMART sensor logging to isolate FW-5.4.0-RC1 68°C soft thermal trip curve.',
        created_at: '2026-12-26T17:15:00Z',
      },
      {
        id: 'rt-002',
        project_id: 'proj-apex-g5',
        firmware_id: 'fw-apx-540',
        benchmark_tool: 'FIO',
        workload_name: 'randwrite_4k_qd64',
        parameter_name: 'write_iops',
        reason: 'Host/PCIe mismatch detected (Gen4 on Lab-Bench-G5-02 vs Gen5 on Lab-Bench-G5-01) plus high CV% (6.2%).',
        priority: 'high',
        status: 'in_progress',
        assignee: 'Elena Vance',
        evidence_notes: 'Re-run on Lab-Bench-G5-01 at 80% drive fill after full preconditioning.',
        created_at: '2026-12-27T09:40:00Z',
      },
      {
        id: 'rt-003',
        project_id: 'proj-apex-g5',
        firmware_id: 'fw-apx-540',
        benchmark_tool: 'FIO',
        workload_name: 'randread_4k_qd64',
        parameter_name: 'clat_p99',
        reason: 'p99 tail latency degraded +14.04% vs baseline; temperature & power telemetry missing on current run.',
        priority: 'high',
        status: 'open',
        assignee: 'Marcus Chen',
        evidence_notes: 'Capture missing telemetry channels and inspect NVMe read-retry counters.',
        created_at: '2026-12-27T14:05:00Z',
      },
    ],
    users: [
      { id: 'u-admin', email: 'elena.vance@company.internal', full_name: 'Elena Vance', role: 'admin', sso_subject: 'oidc|evance', is_active: true, project_ids: [] },
      { id: 'u-eng', email: 'marcus.chen@company.internal', full_name: 'Marcus Chen', role: 'engineer', sso_subject: 'oidc|mchen', is_active: true, project_ids: ['proj-apex-g5', 'proj-nova-g4'] },
      { id: 'u-rev', email: 'priya.nair@company.internal', full_name: 'Priya Nair', role: 'reviewer', sso_subject: 'oidc|pnair', is_active: true, project_ids: [] },
      { id: 'u-view', email: 'alex.kim@company.internal', full_name: 'Alex Kim', role: 'viewer', sso_subject: 'oidc|akim', is_active: true, project_ids: ['proj-apex-g5'] },
    ],
    auditLogs: [
      { id: 'aud-1', user_email: 'elena.vance@company.internal', action: 'system.initialized', resource_type: 'database', resource_id: 'local', details: { projects: 3, zero_external_ai: true }, created_at: '2026-12-20T08:00:00Z' },
      { id: 'aud-2', user_email: 'marcus.chen@company.internal', action: 'import.completed', resource_type: 'import_batch', resource_id: 'batch-seed-proj-apex-g5', project_id: 'proj-apex-g5', details: { rows: 168, duplicates_blocked: 4 }, created_at: '2026-12-26T16:10:00Z' },
      { id: 'aud-3', user_email: 'priya.nair@company.internal', action: 'firmware.approved', resource_type: 'firmware', resource_id: 'fw-apx-520', project_id: 'proj-apex-g5', details: { version: 'FW-5.2.0-GA', role: 'baseline' }, created_at: '2026-10-12T18:30:00Z' },
      { id: 'aud-4', user_email: 'elena.vance@company.internal', action: 'retest.created', resource_type: 'retest_ticket', resource_id: 'rt-002', project_id: 'proj-apex-g5', details: { priority: 'high', reason: 'PCIe mismatch' }, created_at: '2026-12-27T09:40:00Z' },
    ],
  };
}
