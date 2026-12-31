import { useRef, useState } from 'react';
import {
  Download,
  KeyRound,
  Plus,
  RotateCcw,
  Shield,
  Upload,
  Users,
} from 'lucide-react';
import type { AppDatabase, AuditLogEntry, Project, Role, UserAccount } from '../types.ts';
import { ROLE_PERMISSIONS } from '../lib/store.ts';
import { triggerTextDownload } from '../lib/parsers.ts';

interface AdminViewProps {
  db: AppDatabase;
  users: UserAccount[];
  activeUser: UserAccount;
  onSwitchUser: (userId: string) => void;
  projects: Project[];
  auditLogs: AuditLogEntry[];
  canManageUsers: boolean;
  canViewAudit: boolean;
  onAddUser: (u: Omit<UserAccount, 'id'>) => void;
  onUpdateUserRole: (userId: string, role: Role) => void;
  onImportWorkspaceJson: (snapshot: AppDatabase) => void;
  onExportWorkspaceJson: () => void;
  onResetDemoData: () => void;
}

export function AdminView({
  db,
  users,
  activeUser,
  onSwitchUser,
  projects,
  auditLogs,
  canManageUsers,
  canViewAudit,
  onAddUser,
  onUpdateUserRole,
  onImportWorkspaceJson,
  onExportWorkspaceJson,
  onResetDemoData,
}: AdminViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('engineer');
  const [restoreError, setRestoreError] = useState('');
  const importRef = useRef<HTMLInputElement | null>(null);

  const roleBadge: Record<Role, string> = {
    admin: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
    engineer: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    reviewer: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    viewer: 'bg-slate-500/15 text-slate-600 dark:text-slate-400',
  };

  return (
    <div className="space-y-5">
      {/* Active User Persona Switcher (for testing RBAC live) */}
      <div className="panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-brand/30 bg-brand-soft/20">
        <div className="flex items-start gap-3">
          <KeyRound className="w-5 h-5 text-brand shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Company SSO & RBAC Session Preview
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Production backend supports OIDC JWT and SAML reverse-proxy headers (<code className="font-mono">X-Forwarded-Email</code> / <code className="font-mono">X-Forwarded-Role</code>). Switch active user below to test role-based permissions live.
            </p>
          </div>
        </div>
        <select
          value={activeUser.id}
          onChange={(e) => onSwitchUser(e.target.value)}
          className="input-field sm:w-72 text-xs"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.full_name} ({u.role.toUpperCase()})
            </option>
          ))}
        </select>
      </div>

      {/* Users & Add Form */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="panel xl:col-span-2 overflow-hidden">
          <div className="px-4 py-3 border-b border-borderc flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-brand" />
              <h3 className="text-sm font-semibold text-ink">Users & Project-Level Access</h3>
            </div>
            <span className="text-xs text-ink-muted">{users.length} accounts</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted border-b border-borderc text-[11px] uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5">User</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Project Access</th>
                  <th className="px-3 py-2.5">Permissions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderc">
                {users.map((u) => (
                  <tr key={u.id} className={u.id === activeUser.id ? 'bg-brand-soft/20' : ''}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{u.full_name}</div>
                      <div className="font-mono text-[11px] text-ink-muted">{u.email}</div>
                    </td>
                    <td className="px-3 py-3">
                      {canManageUsers ? (
                        <select
                          value={u.role}
                          onChange={(e) => onUpdateUserRole(u.id, e.target.value as Role)}
                          className="input-field py-1 text-xs w-28"
                        >
                          <option value="admin">admin</option>
                          <option value="engineer">engineer</option>
                          <option value="reviewer">reviewer</option>
                          <option value="viewer">viewer</option>
                        </select>
                      ) : (
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${roleBadge[u.role]}`}>
                          {u.role}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-ink-muted">
                      {u.role === 'admin' || u.project_ids.length === 0
                        ? 'All projects'
                        : u.project_ids
                            .map((id) => projects.find((p) => p.id === id)?.code ?? id)
                            .join(', ')}
                    </td>
                    <td className="px-3 py-3 text-[11px] text-ink-muted">
                      {ROLE_PERMISSIONS[u.role].length} grants
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          {canManageUsers ? (
            <form
              className="panel p-4 space-y-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim() || !email.trim()) return;
                onAddUser({
                  full_name: name.trim(),
                  email: email.trim().toLowerCase(),
                  role,
                  is_active: true,
                  project_ids: [],
                });
                setName('');
                setEmail('');
              }}
            >
              <h3 className="text-sm font-semibold text-ink">Provision User</h3>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full Name" className="input-field text-xs" required />
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="user@company.internal" className="input-field text-xs" required />
              <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="input-field text-xs">
                <option value="admin">Administrator</option>
                <option value="engineer">Test Engineer</option>
                <option value="reviewer">Reviewer</option>
                <option value="viewer">Read-only Viewer</option>
              </select>
              <button type="submit" className="btn-primary w-full text-xs">
                <Plus className="w-3.5 h-3.5" /> Add User
              </button>
            </form>
          ) : (
            <div className="panel p-4 text-xs text-ink-muted">
              Only Administrators can provision users or modify role grants.
            </div>
          )}

          <div className="panel p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-ink">Local Workspace Data</h3>
            <p className="text-xs text-ink-muted">
              Back up, restore, or reset local validation projects, firmware builds, imports, and audit logs.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerTextDownload(
                    JSON.stringify(db, null, 2),
                    `ssd_perf_workspace_${new Date().toISOString().slice(0, 10)}.json`,
                  );
                  onExportWorkspaceJson();
                }}
                className="btn-secondary text-xs py-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Backup JSON
              </button>
              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="btn-secondary text-xs py-1.5"
              >
                <Upload className="w-3.5 h-3.5" /> Restore JSON
              </button>
              <input
                ref={importRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const text = await file.text();
                    const parsed = JSON.parse(text) as AppDatabase;
                    if (
                      !parsed ||
                      !Array.isArray(parsed.projects) ||
                      !Array.isArray(parsed.firmwares) ||
                      !Array.isArray(parsed.results) ||
                      !Array.isArray(parsed.users) ||
                      parsed.projects.length === 0
                    ) {
                      setRestoreError('Invalid backup file: missing required workspace arrays.');
                      return;
                    }
                    setRestoreError('');
                    onImportWorkspaceJson(parsed);
                  } catch {
                    setRestoreError('Failed to parse JSON backup file.');
                  }
                }}
              />
            </div>
            {restoreError && <p className="text-[11px] text-rose-500 font-medium">{restoreError}</p>}
            <button onClick={onResetDemoData} className="btn-secondary w-full text-xs">
              <RotateCcw className="w-3.5 h-3.5" /> Reset Demo Dataset
            </button>
          </div>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="panel overflow-hidden">
        <div className="px-4 py-3 border-b border-borderc flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-brand" />
            <h3 className="text-sm font-semibold text-ink">Security & Change Audit Log</h3>
          </div>
          <span className="text-xs text-ink-muted">{auditLogs.length} events</span>
        </div>
        {canViewAudit ? (
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted border-b border-borderc text-[11px] uppercase text-ink-muted sticky top-0">
                <tr>
                  <th className="px-4 py-2">Timestamp</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Resource</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderc">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-surface-muted/40">
                    <td className="px-4 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                      {log.created_at.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">{log.user_email}</td>
                    <td className="px-3 py-2 font-semibold text-ink">{log.action}</td>
                    <td className="px-3 py-2 text-ink-muted">{log.resource_type}</td>
                    <td className="px-3 py-2 font-mono text-[10.5px] text-ink-muted truncate max-w-xs">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-4 text-xs text-ink-muted">
            Audit logs require Administrator or Reviewer role permissions.
          </p>
        )}
      </div>
    </div>
  );
}
