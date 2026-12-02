import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Database, GitFork, ArrowDownRight, Eye, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';

export const CustomETLNode = memo(({ id, data, selected, isSelected }: any) => {
  const category = data.category || 'transform';
  const status = data.status || 'idle'; // idle, running, completed, error
  const active = Boolean(selected || isSelected);

  let borderColor = 'border-slate-700';
  let badgeColor = 'bg-blue-500/20 text-blue-400 border-blue-500/30';
  let Icon = GitFork;

  if (category === 'source') {
    badgeColor = 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
    borderColor = active ? 'border-emerald-400 ring-2 ring-emerald-400/25' : 'border-emerald-500/40';
    Icon = Database;
  } else if (category === 'target') {
    badgeColor = 'bg-purple-500/20 text-purple-400 border-purple-500/30';
    borderColor = active ? 'border-purple-400 ring-2 ring-purple-400/25' : 'border-purple-500/40';
    Icon = Database;
  } else {
    borderColor = active ? 'border-blue-400 ring-2 ring-blue-400/25' : 'border-slate-700';
  }

  return (
    <div className={`w-64 rounded-xl bg-slate-900 border ${borderColor} shadow-xl p-3.5 space-y-2 select-none transition-all`}>
      {/* Input Handle */}
      {category !== 'source' && (
        <Handle
          type="target"
          position={Position.Left}
          className="!w-3.5 !h-3.5 !bg-blue-500 hover:!bg-amber-400 !border-2 !border-slate-900 rounded-full -left-2 transition-colors"
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">
            <Icon className="w-4 h-4 text-blue-400" />
          </div>
          <div>
            <div className="text-xs font-bold text-white truncate max-w-[120px]">{data.label || 'Node'}</div>
            <div className="text-[10px] text-slate-400 font-mono">{data.sublabel || data.table || category.toUpperCase()}</div>
          </div>
        </div>

        <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border uppercase ${badgeColor}`}>
          {category}
        </span>
      </div>

      {/* Node Info / Status */}
      <div className="px-2 py-1 rounded bg-slate-950/60 border border-slate-800 text-[11px] text-slate-300 flex items-center justify-between font-mono">
        <span className="truncate max-w-[140px] text-[10px] text-slate-400">
          {data.transformType || data.table || 'Configured'}
        </span>
        <div className="flex items-center gap-1.5">
          {category === 'target' && (
            <span className="text-[9px] uppercase px-1 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
              {String(data.mode || 'replace')}
            </span>
          )}
          {status === 'running' && <Loader2 className="w-3 h-3 text-blue-400 animate-spin" />}
          {status === 'completed' && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
          {status === 'error' && <AlertTriangle className="w-3 h-3 text-rose-400" />}
        </div>
      </div>

      {/* Quick Action footer */}
      {category === 'transform' && data.onPreviewNode && (
        <div className="pt-1 flex justify-end">
          <button
            onClick={(e) => {
              e.stopPropagation();
              data.onPreviewNode(id);
            }}
            className="px-2 py-0.5 text-[10px] rounded bg-slate-800 hover:bg-slate-700 text-blue-300 flex items-center gap-1 border border-slate-700 transition"
          >
            <Eye className="w-3 h-3" />
            <span>Preview Diff</span>
          </button>
        </div>
      )}

      {/* Output Handle */}
      {category !== 'target' && (
        <Handle
          type="source"
          position={Position.Right}
          className="!w-3.5 !h-3.5 !bg-blue-500 hover:!bg-amber-400 !border-2 !border-slate-900 rounded-full -right-2 transition-colors"
        />
      )}
    </div>
  );
});
