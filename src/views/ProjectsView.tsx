import { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Cpu,
  FolderPlus,
  HardDrive,
  Layers,
  Plus,
  Server,
} from 'lucide-react';
import type { FirmwareVersion, HostSystem, Project, SSDVariant } from '../types.ts';

interface ProjectsViewProps {
  projects: Project[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  variants: SSDVariant[];
  hosts: HostSystem[];
  firmwares: FirmwareVersion[];
  canWrite: boolean;
  canArchive: boolean;
  onCreateProject: (p: Omit<Project, 'id' | 'created_at' | 'updated_at'>) => void;
  onToggleArchive: (id: string) => void;
  onAddVariant: (v: Omit<SSDVariant, 'id'>) => void;
  onAddHost: (h: Omit<HostSystem, 'id'>) => void;
  onAddFirmware: (fw: Omit<FirmwareVersion, 'id'>) => void;
  onApproveFirmware: (id: string) => void;
}

export function ProjectsView({
  projects,
  activeProjectId,
  onSelectProject,
  variants,
  hosts,
  firmwares,
  canWrite,
  canArchive,
  onCreateProject,
  onToggleArchive,
  onAddVariant,
  onAddHost,
  onAddFirmware,
  onApproveFirmware,
}: ProjectsViewProps) {
  const [subTab, setSubTab] = useState<'projects' | 'variants' | 'hosts' | 'firmware'>('projects');

  // Forms
  const [pName, setPName] = useState('');
  const [pCode, setPCode] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pOwner, setPOwner] = useState('Validation Team');

  const [vModel, setVModel] = useState('');
  const [vCap, setVCap] = useState(4096);
  const [vIface, setVIface] = useState('PCIe Gen5 x4 NVMe 2.0');
  const [vForm, setVForm] = useState('E3.S 1T');
  const [vNand, setVNand] = useState('3D TLC');

  const [hName, setHName] = useState('');
  const [hCpu, setHCpu] = useState('');
  const [hOs, setHOs] = useState('Ubuntu 24.04 LTS');
  const [hSlot, setHSlot] = useState('CPU Direct PCIe Gen5 x4');
  const [hPlan, setHPlan] = useState('Performance');

  const [fwVer, setFwVer] = useState('');
  const [fwRole, setFwRole] = useState<FirmwareVersion['role']>('history');
  const [fwDate, setFwDate] = useState(new Date().toISOString().slice(0, 10));
  const [fwLog, setFwLog] = useState('');

  const activeVariants = variants.filter((v) => v.project_id === activeProjectId);
  const activeFirmwares = firmwares
    .filter((f) => f.project_id === activeProjectId)
    .sort((a, b) => b.release_date.localeCompare(a.release_date));

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'projects', label: 'Projects', icon: FolderPlus },
          { id: 'variants', label: `SSD Variants (${activeVariants.length})`, icon: HardDrive },
          { id: 'hosts', label: `Host Systems (${hosts.length})`, icon: Server },
          { id: 'firmware', label: `Firmware History (${activeFirmwares.length})`, icon: Layers },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition border ${
                active
                  ? 'bg-brand text-white dark:text-slate-950 border-brand'
                  : 'bg-surface-elevated border-borderc text-ink-secondary hover:bg-surface-muted'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Projects */}
      {subTab === 'projects' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3">
            {projects.map((p) => {
              const selected = p.id === activeProjectId;
              return (
                <div
                  key={p.id}
                  onClick={() => onSelectProject(p.id)}
                  className={`panel p-4 cursor-pointer transition border ${
                    selected ? 'border-brand ring-1 ring-brand/40' : 'hover:border-borderc-strong'
                  } ${p.status === 'archived' ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[10px] font-semibold text-brand uppercase">
                        {p.code}
                      </span>
                      <h4 className="text-sm font-semibold text-ink mt-0.5">{p.name}</h4>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                        p.status === 'active'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-500/15 text-slate-500'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted mt-2 line-clamp-2">{p.description}</p>
                  <div className="mt-3 pt-2.5 border-t border-borderc flex items-center justify-between text-[11px] text-ink-muted">
                    <span>Owner: {p.owner_name}</span>
                    {canArchive && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleArchive(p.id);
                        }}
                        className="inline-flex items-center gap-1 hover:text-ink"
                      >
                        <Archive className="w-3 h-3" />
                        {p.status === 'active' ? 'Archive' : 'Restore'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {canWrite && (
            <form
              className="panel p-4 space-y-3 h-fit"
              onSubmit={(e) => {
                e.preventDefault();
                if (!pName.trim() || !pCode.trim()) return;
                onCreateProject({
                  name: pName.trim(),
                  code: pCode.trim().toUpperCase(),
                  description: pDesc.trim(),
                  owner_name: pOwner.trim() || 'Validation Team',
                  status: 'active',
                });
                setPName('');
                setPCode('');
                setPDesc('');
              }}
            >
              <h3 className="text-sm font-semibold text-ink">Create New SSD Project</h3>
              <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Project Name (e.g. Orion Gen5 U.2)" className="input-field text-xs" required />
              <input value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="Code (e.g. ORN-G5-U2)" className="input-field text-xs font-mono" required />
              <input value={pOwner} onChange={(e) => setPOwner(e.target.value)} placeholder="Lead Owner" className="input-field text-xs" />
              <textarea value={pDesc} onChange={(e) => setPDesc(e.target.value)} placeholder="Validation scope & target benchmarks..." rows={3} className="input-field text-xs" />
              <button type="submit" className="btn-primary w-full text-xs">
                <Plus className="w-3.5 h-3.5" />
                Create Project
              </button>
            </form>
          )}
        </div>
      )}

      {/* SSD Variants */}
      {subTab === 'variants' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="panel xl:col-span-2 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted border-b border-borderc text-[11px] uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5">Model</th>
                  <th className="px-3 py-2.5">Capacity</th>
                  <th className="px-3 py-2.5">Interface</th>
                  <th className="px-3 py-2.5">Form Factor</th>
                  <th className="px-3 py-2.5">NAND / Controller</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderc">
                {activeVariants.map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-ink">{v.model_name}</td>
                    <td className="px-3 py-3 tabular-nums">{v.capacity_gb} GB</td>
                    <td className="px-3 py-3">{v.interface}</td>
                    <td className="px-3 py-3">{v.form_factor}</td>
                    <td className="px-3 py-3 text-ink-muted">
                      {v.nand_type} {v.controller ? `· ${v.controller}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canWrite && (
            <form
              className="panel p-4 space-y-2.5 h-fit"
              onSubmit={(e) => {
                e.preventDefault();
                if (!vModel.trim()) return;
                onAddVariant({
                  project_id: activeProjectId,
                  model_name: vModel.trim(),
                  capacity_gb: Number(vCap),
                  interface: vIface,
                  form_factor: vForm,
                  nand_type: vNand,
                  controller: '',
                  power_profile: '15W Active',
                });
                setVModel('');
              }}
            >
              <h3 className="text-sm font-semibold text-ink">Add SSD Variant</h3>
              <input value={vModel} onChange={(e) => setVModel(e.target.value)} placeholder="Model SKU" className="input-field text-xs font-mono" required />
              <input type="number" value={vCap} onChange={(e) => setVCap(Number(e.target.value))} placeholder="Capacity (GB)" className="input-field text-xs" />
              <input value={vIface} onChange={(e) => setVIface(e.target.value)} placeholder="Interface" className="input-field text-xs" />
              <input value={vForm} onChange={(e) => setVForm(e.target.value)} placeholder="Form Factor" className="input-field text-xs" />
              <input value={vNand} onChange={(e) => setVNand(e.target.value)} placeholder="NAND Type" className="input-field text-xs" />
              <button type="submit" className="btn-primary w-full text-xs">
                <Plus className="w-3.5 h-3.5" /> Add Variant
              </button>
            </form>
          )}
        </div>
      )}

      {/* Hosts */}
      {subTab === 'hosts' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3">
            {hosts.map((h) => (
              <div key={h.id} className="panel p-4 text-xs space-y-1.5">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-brand" />
                  <h4 className="font-semibold text-ink text-sm">{h.name}</h4>
                </div>
                <p className="text-ink-secondary">{h.cpu} · {h.memory}</p>
                <p className="text-ink-muted">OS: {h.os_version} ({h.kernel})</p>
                <p className="text-ink-muted">Slot: {h.pcie_slot} · Driver: {h.nvme_driver}</p>
                <p className="text-ink-muted">Power Plan: {h.power_plan} · {h.cooling_profile}</p>
              </div>
            ))}
          </div>
          {canWrite && (
            <form
              className="panel p-4 space-y-2.5 h-fit"
              onSubmit={(e) => {
                e.preventDefault();
                if (!hName.trim() || !hCpu.trim()) return;
                onAddHost({
                  name: hName.trim(),
                  cpu: hCpu.trim(),
                  chipset: '',
                  memory: '64GB DDR5',
                  os_version: hOs,
                  kernel: '',
                  nvme_driver: 'nvme in-kernel',
                  pcie_slot: hSlot,
                  bios_version: '',
                  power_plan: hPlan,
                  cooling_profile: 'Controlled 25°C Airflow',
                });
                setHName('');
                setHCpu('');
              }}
            >
              <h3 className="text-sm font-semibold text-ink">Register Host Platform</h3>
              <input value={hName} onChange={(e) => setHName(e.target.value)} placeholder="Host Name (e.g. Lab-Bench-G5-03)" className="input-field text-xs" required />
              <input value={hCpu} onChange={(e) => setHCpu(e.target.value)} placeholder="CPU" className="input-field text-xs" required />
              <input value={hOs} onChange={(e) => setHOs(e.target.value)} placeholder="OS Version" className="input-field text-xs" />
              <input value={hSlot} onChange={(e) => setHSlot(e.target.value)} placeholder="PCIe Slot" className="input-field text-xs" />
              <input value={hPlan} onChange={(e) => setHPlan(e.target.value)} placeholder="Power Plan" className="input-field text-xs" />
              <button type="submit" className="btn-primary w-full text-xs">
                <Plus className="w-3.5 h-3.5" /> Add Host
              </button>
            </form>
          )}
        </div>
      )}

      {/* Firmware History */}
      {subTab === 'firmware' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="panel xl:col-span-2 divide-y divide-borderc">
            {activeFirmwares.map((f) => (
              <div key={f.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-semibold text-ink">{f.version}</span>
                    <span className="px-2 py-0.5 rounded bg-surface-muted border border-borderc text-[10px] font-semibold uppercase text-ink-secondary">
                      {f.role}
                    </span>
                    {f.is_approved && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> Approved
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted mt-1">{f.changelog || 'No release notes entered.'}</p>
                  <p className="text-[11px] text-ink-muted mt-1">
                    Release Date: {f.release_date}
                    {f.approved_by ? ` · Approved by ${f.approved_by}` : ''}
                  </p>
                </div>
                {canWrite && !f.is_approved && (
                  <button onClick={() => onApproveFirmware(f.id)} className="btn-secondary text-xs py-1 px-3 shrink-0">
                    Approve Baseline
                  </button>
                )}
              </div>
            ))}
          </div>

          {canWrite && (
            <form
              className="panel p-4 space-y-2.5 h-fit"
              onSubmit={(e) => {
                e.preventDefault();
                if (!fwVer.trim()) return;
                onAddFirmware({
                  project_id: activeProjectId,
                  version: fwVer.trim(),
                  role: fwRole,
                  release_date: fwDate,
                  changelog: fwLog.trim(),
                  is_approved: false,
                });
                setFwVer('');
                setFwLog('');
              }}
            >
              <h3 className="text-sm font-semibold text-ink">Add Firmware Build</h3>
              <input value={fwVer} onChange={(e) => setFwVer(e.target.value)} placeholder="Version (e.g. FW-5.4.1-RC2)" className="input-field text-xs font-mono" required />
              <select value={fwRole} onChange={(e) => setFwRole(e.target.value as FirmwareVersion['role'])} className="input-field text-xs">
                <option value="current">Current Candidate</option>
                <option value="previous">Previous Tested</option>
                <option value="baseline">Approved Baseline</option>
                <option value="history">History</option>
              </select>
              <input type="date" value={fwDate} onChange={(e) => setFwDate(e.target.value)} className="input-field text-xs" />
              <textarea value={fwLog} onChange={(e) => setFwLog(e.target.value)} placeholder="Release changelog & key FTL changes..." rows={3} className="input-field text-xs" />
              <button type="submit" className="btn-primary w-full text-xs">
                <Plus className="w-3.5 h-3.5" /> Add Firmware
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
