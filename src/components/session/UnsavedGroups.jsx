import { dotOfChromeColor } from '../common/sessionColors'

export default function UnsavedGroups({ groups, onImport }) {
  if (!groups.length) return null
  return (
    <div className="mb-4 p-2.5 rounded-xl border border-slate-800/60 bg-slate-900/20">
      <p className="text-[9px] font-bold tracking-[0.15em] text-slate-400 uppercase mb-2">
        Open in this browser, not saved ({groups.length})
      </p>
      <div className="space-y-1.5">
        {groups.map(g => (
          <div key={g.id} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 min-w-0 text-[11px] text-slate-300">
              <span className={`w-2 h-2 rounded-full shrink-0 ${dotOfChromeColor(g.color)}`} />
              <span className="truncate">{g.title || 'Untitled group'}</span>
              <span className="text-[9px] text-slate-500 shrink-0">{g.tabs.length} tabs</span>
            </span>
            <button onClick={() => onImport(g)} className="text-[10px] font-bold text-orange-400 hover:underline shrink-0">
              Save
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}