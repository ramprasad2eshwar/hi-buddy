import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  BenchmarkResult,
  BenchmarkTool,
  FirmwareVersion,
  HostSystem,
  ImportBatch,
  MappingTemplate,
  Project,
  SSDVariant,
} from '../types.ts';
import {
  BENCHMARK_TOOLS,
  CANONICAL_FIELDS,
  buildSampleTemplateCsv,
  detectToolFormat,
  inferColumnMap,
  normalizeImportRows,
  parseUploadedFile,
  triggerTextDownload,
} from '../lib/parsers.ts';

interface ImportViewProps {
  project: Project;
  variants: SSDVariant[];
  hosts: HostSystem[];
  firmwares: FirmwareVersion[];
  existingResults: BenchmarkResult[];
  importBatches: ImportBatch[];
  mappingTemplates: MappingTemplate[];
  canImport: boolean;
  onCompleteImport: (batch: ImportBatch, rows: BenchmarkResult[]) => void;
  onSaveMappingTemplate: (name: string, tool: BenchmarkTool, map: Record<string, string | null>) => void;
}

export function ImportView({
  project,
  variants,
  hosts,
  firmwares,
  existingResults,
  importBatches,
  mappingTemplates,
  canImport,
  onCompleteImport,
  onSaveMappingTemplate,
}: ImportViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [firmwareId, setFirmwareId] = useState(firmwares[firmwares.length - 1]?.id ?? '');
  const [variantId, setVariantId] = useState(variants[0]?.id ?? '');
  const [hostId, setHostId] = useState(hosts[0]?.id ?? '');

  // Keep target selectors synced when active project changes
  useEffect(() => {
    setFirmwareId((old) =>
      firmwares.some((f) => f.id === old) ? old : firmwares[firmwares.length - 1]?.id ?? '',
    );
  }, [firmwares]);
  useEffect(() => {
    setVariantId((old) => (variants.some((v) => v.id === old) ? old : variants[0]?.id ?? ''));
  }, [variants]);
  useEffect(() => {
    setHostId((old) => (hosts.some((h) => h.id === old) ? old : hosts[0]?.id ?? ''));
  }, [hosts]);

  // Parsed staging state
  const [stagedFile, setStagedFile] = useState<{
    name: string;
    hash: string;
    headers: string[];
    rows: Record<string, unknown>[];
    detectedTool: BenchmarkTool;
    confidence: number;
  } | null>(null);
  const [selectedTool, setSelectedTool] = useState<BenchmarkTool>('CrystalDiskMark');
  const [colMap, setColMap] = useState<Record<string, string | null>>({});
  const [templateName, setTemplateName] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    title: string;
    detail: string;
    errors?: { row: number; error: string }[];
  } | null>(null);

  const handleFile = async (file: File) => {
    setFeedback(null);
    try {
      const parsed = await parseUploadedFile(file);
      if (!parsed.headers.length || !parsed.rows.length) {
        setFeedback({ type: 'error', title: 'Empty or unreadable file', detail: 'Ensure the first sheet/file contains a header row and at least one measurement row.' });
        return;
      }

      const duplicateBatch = importBatches.find(
        (b) => b.project_id === project.id && b.file_hash === parsed.fileHash,
      );
      if (duplicateBatch) {
        setFeedback({
          type: 'warning',
          title: 'Duplicate file detected',
          detail: `This exact file fingerprint was already imported as "${duplicateBatch.filename}" on ${duplicateBatch.created_at.slice(0, 10)}. Row-level fingerprints will also block duplicate records.`,
        });
      }

      const detected = detectToolFormat(parsed.headers, file.name, parsed.rows);
      setStagedFile({
        name: file.name,
        hash: parsed.fileHash,
        headers: parsed.headers,
        rows: parsed.rows,
        detectedTool: detected.tool,
        confidence: detected.confidence,
      });
      setSelectedTool(detected.tool);
      setColMap(inferColumnMap(parsed.headers));
    } catch (err) {
      setFeedback({
        type: 'error',
        title: 'Parse error',
        detail: err instanceof Error ? err.message : 'Unable to parse uploaded file.',
      });
    }
  };

  const applyTemplate = (tpl: MappingTemplate) => {
    setSelectedTool(tpl.tool_name);
    setColMap({ ...tpl.column_map });
  };

  const commitImport = () => {
    if (!stagedFile || !firmwareId) return;
    if (!colMap.parameter_name || !colMap.value) {
      setFeedback({
        type: 'error',
        title: 'Incomplete column mapping',
        detail: 'Both "Parameter / Metric" and "Measured Value" must be mapped before importing.',
      });
      return;
    }

    const batchId = `batch-${Date.now().toString(36)}`;
    const existingFps = new Set(existingResults.map((r) => r.row_fingerprint));
    const { validResults, errors, duplicateCount } = normalizeImportRows({
      rawRows: stagedFile.rows,
      columnMap: colMap,
      projectId: project.id,
      firmwareId,
      variantId: variantId || null,
      hostId: hostId || null,
      toolName: selectedTool,
      existingFingerprints: existingFps,
      batchId,
    });

    const batch: ImportBatch = {
      id: batchId,
      project_id: project.id,
      filename: stagedFile.name,
      tool_name: selectedTool,
      file_hash: stagedFile.hash,
      row_count: validResults.length,
      duplicate_count: duplicateCount,
      error_count: errors.length,
      status: validResults.length > 0 ? (errors.length > 0 ? 'partial' : 'completed') : 'failed',
      imported_by: 'current-user',
      created_at: new Date().toISOString(),
    };

    onCompleteImport(batch, validResults);
    setFeedback({
      type: validResults.length > 0 ? 'success' : 'warning',
      title: `Import finished: ${validResults.length} row(s) added`,
      detail: `${duplicateCount} duplicate(s) blocked · ${errors.length} validation error(s).`,
      errors: errors.slice(0, 10),
    });
    setStagedFile(null);
  };

  const projectBatches = importBatches.filter((b) => b.project_id === project.id);

  return (
    <div className="space-y-5">
      {/* Feedback banner */}
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : feedback.type === 'warning'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold">{feedback.title}</p>
              <p className="mt-0.5 opacity-90">{feedback.detail}</p>
              {feedback.errors && feedback.errors.length > 0 && (
                <ul className="mt-1.5 list-disc list-inside space-y-0.5 font-mono text-[11px]">
                  {feedback.errors.map((e, i) => (
                    <li key={i}>
                      Row {e.row}: {e.error}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Upload & Target Context */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="panel p-4 xl:col-span-2 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-ink-muted uppercase mb-1">
                Target Firmware
              </label>
              <select value={firmwareId} onChange={(e) => setFirmwareId(e.target.value)} className="input-field text-xs font-mono">
                {firmwares.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.version} ({f.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-muted uppercase mb-1">
                SSD Variant
              </label>
              <select value={variantId} onChange={(e) => setVariantId(e.target.value)} className="input-field text-xs">
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.model_name} ({v.capacity_gb}GB)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-muted uppercase mb-1">
                Host Platform
              </label>
              <select value={hostId} onChange={(e) => setHostId(e.target.value)} className="input-field text-xs">
                {hosts.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!canImport) return;
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFile(f);
            }}
            onClick={() => canImport && fileRef.current?.click()}
            className={`rounded-xl border-2 border-dashed p-8 text-center transition ${
              canImport
                ? 'border-borderc-strong hover:border-brand hover:bg-brand-soft/30 cursor-pointer'
                : 'border-borderc opacity-60 cursor-not-allowed'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
                e.target.value = '';
              }}
            />
            <Upload className="w-8 h-8 text-brand mx-auto mb-2.5" />
            <p className="text-sm font-semibold text-ink">
              Drop Excel (.xlsx/.xls) or CSV benchmark report here
            </p>
            <p className="text-xs text-ink-muted mt-1">
              Auto-detects CrystalDiskMark, PCMark 10, IOzone, FIO, AS SSD, ATTO, DiskSpd, Iometer & Custom formats
            </p>
            {!canImport && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-2 font-medium">
                Your current role does not have import permissions. Switch to Admin or Test Engineer in User Management.
              </p>
            )}
          </div>
        </div>

        {/* Sample Templates */}
        <div className="panel p-4">
          <div className="flex items-center gap-2 mb-3">
            <FileSpreadsheet className="w-4 h-4 text-brand" />
            <h3 className="text-sm font-semibold text-ink">Sample Templates (CSV)</h3>
          </div>
          <p className="text-xs text-ink-muted mb-3">
            Download schema-validated sample files for any supported benchmark tool to test bulk imports immediately.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {BENCHMARK_TOOLS.map((tool) => (
              <button
                key={tool}
                onClick={() =>
                  triggerTextDownload(
                    buildSampleTemplateCsv(tool),
                    `sample_${tool.toLowerCase().replace(/\s+/g, '_')}.csv`,
                  )
                }
                className="btn-secondary justify-between text-xs py-1.5 px-2.5"
              >
                <span className="truncate">{tool}</span>
                <Download className="w-3.5 h-3.5 shrink-0 text-ink-muted" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Column Mapping Staging Area */}
      {stagedFile && (
        <div className="panel p-4 space-y-4 border-brand/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-borderc">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Sparkles className="w-4 h-4 text-brand" />
                <h3 className="text-sm font-semibold text-ink">Staging: {stagedFile.name}</h3>
                <span className="px-2 py-0.5 rounded-full bg-brand/15 text-brand text-[11px] font-semibold">
                  Auto-detected: {stagedFile.detectedTool} ({Math.round(stagedFile.confidence * 100)}%)
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                {stagedFile.rows.length} rows detected · {stagedFile.headers.length} columns · Fingerprint: <code className="font-mono">{stagedFile.hash}</code>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={selectedTool}
                onChange={(e) => setSelectedTool(e.target.value as BenchmarkTool)}
                className="input-field w-auto text-xs py-1.5"
              >
                {BENCHMARK_TOOLS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button onClick={() => setStagedFile(null)} className="btn-secondary text-xs py-1.5 px-3">
                Cancel
              </button>
              <button onClick={commitImport} className="btn-primary text-xs py-1.5 px-4">
                Validate & Import
              </button>
            </div>
          </div>

          {mappingTemplates.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-ink-muted font-medium">Reusable Templates:</span>
              {mappingTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => applyTemplate(tpl)}
                  className="px-2.5 py-1 rounded-full bg-surface-muted border border-borderc hover:border-brand text-ink-secondary hover:text-ink"
                >
                  {tpl.name} ({tpl.tool_name})
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {CANONICAL_FIELDS.map((field) => (
              <div key={field.key}>
                <label className="block text-[11px] text-ink-muted mb-1">
                  {field.label} {field.required && <span className="text-rose-500">*</span>}
                </label>
                <select
                  value={colMap[field.key] ?? ''}
                  onChange={(e) => setColMap((prev) => ({ ...prev, [field.key]: e.target.value || null }))}
                  className="input-field text-xs py-1.5"
                >
                  <option value="">— Unmapped —</option>
                  {stagedFile.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {/* Live Data Preview */}
          <div className="rounded-lg border border-borderc overflow-hidden">
            <div className="px-3 py-2 bg-surface-muted border-b border-borderc text-[11px] font-semibold text-ink-secondary">
              Parsed Preview (first {Math.min(5, stagedFile.rows.length)} of {stagedFile.rows.length} rows)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-surface-elevated border-b border-borderc text-ink-muted">
                  <tr>
                    {stagedFile.headers.slice(0, 8).map((h) => (
                      <th key={h} className="px-2.5 py-1.5 font-mono whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderc">
                  {stagedFile.rows.slice(0, 5).map((r, idx) => (
                    <tr key={idx}>
                      {stagedFile.headers.slice(0, 8).map((h) => (
                        <td key={h} className="px-2.5 py-1.5 font-mono text-ink-secondary whitespace-nowrap">
                          {String(r[h] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-borderc">
            <input
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="Save column mapping as reusable template..."
              className="input-field text-xs py-1.5 max-w-xs"
            />
            <button
              disabled={!templateName.trim()}
              onClick={() => {
                onSaveMappingTemplate(templateName.trim(), selectedTool, colMap);
                setTemplateName('');
              }}
              className="btn-secondary text-xs py-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Save Mapping
            </button>
          </div>
        </div>
      )}

      {/* Import History */}
      <div className="panel overflow-hidden">
        <div className="px-4 py-3 border-b border-borderc flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">Import Audit History</h3>
          <span className="text-xs text-ink-muted">{projectBatches.length} batch(es)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-muted border-b border-borderc text-[11px] uppercase text-ink-muted">
              <tr>
                <th className="px-4 py-2">Filename</th>
                <th className="px-3 py-2">Tool</th>
                <th className="px-3 py-2 text-right">Inserted</th>
                <th className="px-3 py-2 text-right">Duplicates Blocked</th>
                <th className="px-3 py-2 text-right">Errors</th>
                <th className="px-3 py-2">Hash</th>
                <th className="px-3 py-2">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderc">
              {projectBatches.map((b) => (
                <tr key={b.id} className="hover:bg-surface-muted/40">
                  <td className="px-4 py-2.5 font-medium text-ink">{b.filename}</td>
                  <td className="px-3 py-2.5">{b.tool_name}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">{b.row_count}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">{b.duplicate_count}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">{b.error_count}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-ink-muted">{b.file_hash.slice(0, 12)}</td>
                  <td className="px-3 py-2.5 text-ink-muted">{b.created_at.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
