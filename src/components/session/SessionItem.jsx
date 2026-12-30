import { useState, useEffect, useRef } from 'react'
import { SESSION_COLORS } from '../common/sessionColors'

const MenuItem = ({ icon, label, hint, onClick, disabled, danger, title }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    title={title}
    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-[11px] transition-colors ${
      disabled
        ? 'opacity-35 cursor-not-allowed text-slate-400'
        : danger
          ? 'text-red-400 hover:bg-red-500/10'
          : 'text-slate-200 hover:bg-orange-500/10'
    }`}
  >
    <span className="w-4 text-center text-[12px]">{icon}</span>
    <span className="flex-1">{label}</span>
    {hint && <span className="text-[8px] text-slate-500">{hint}</span>}
  </button>
)

const SessionItem = ({
  session, restoreCount, groupStatus,
  onDelete, onRestore, onRename, onRemoveTab, onUngroup, onCloseGroup,
  onAppendTab, onColorChange, onApplyDrift, onDismissDrift
}) => {
  const [isExpanded, setIsExpanded] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [showColors, setShowColors] = useState(false)
  const menuRef = useRef(null)

  const color = SESSION_COLORS[session.color] || SESSION_COLORS.orange
  const isOpen = !!groupStatus?.isOpen
  const restores = restoreCount ?? session.restoreCount ?? 0

  // click outside closes the menu
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false)
        setShowColors(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  const run = (fn) => () => {
    setMenuOpen(false)
    setShowColors(false)
    fn()
  }

  return (
    <div
      className={`group relative bg-slate-900/40 border border-slate-900 border-l-[3px] ${color.border} hover:bg-slate-900/60 rounded-xl p-3.5 transition-all shadow-sm ${
        isOpen ? 'ring-1 ring-emerald-400/40 shadow-[0_0_12px_rgba(52,211,153,0.15)]' : ''
      } ${menuOpen ? 'z-30' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div
          className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer"
          onClick={() => setIsExpanded(v => !v)}
        >
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}`} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-slate-200 font-bold text-xs truncate group-hover:text-orange-400/90 transition-colors tracking-wide">
                {session.title}
              </h3>
              {isOpen && <span className="text-[8px] text-emerald-400 font-mono shrink-0">● OPEN</span>}
            </div>
            <p className="text-slate-600 font-mono text-[8px] mt-0.5 uppercase tracking-tighter truncate">
              {session.date} • {session.tabCount} Anchors
            </p>
          </div>
        </div>

        {/* ── Sanctum menu ── */}
        <div className="relative shrink-0" ref={menuRef}>
          <button
            aria-label="Open Sanctum menu"
            onClick={() => setMenuOpen(v => !v)}
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-orange-500/20 text-orange-400 hover:bg-orange-500/10 transition-colors"
          >
            ⋮
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-9 w-52 z-40 p-1.5 rounded-xl border border-orange-500/30 bg-slate-950/95 backdrop-blur shadow-[0_8px_30px_rgba(0,0,0,0.6)] animate-fade-in">
              <p className="px-3 pt-1 pb-1.5 text-[8px] font-bold tracking-[0.2em] text-orange-400">
                ✧ SANCTUM COMMANDS
              </p>

              <MenuItem icon="✎" label="Rename Workspace" onClick={run(() => onRename(session.id))} />

              <MenuItem
                icon="◉"
                label="Change Portal Color"
                onClick={() => setShowColors(v => !v)}
              />
              {showColors && (
                <div className="flex gap-2 px-3 py-2">
                  {Object.entries(SESSION_COLORS).map(([name, { dot }]) => (
                    <button
                      key={name}
                      title={name}
                      onClick={() => {
                        onColorChange(session.id, name)
                        setMenuOpen(false)
                        setShowColors(false)
                      }}
                      className={`w-5 h-5 rounded-full ${dot} hover:scale-125 transition-transform ${
                        session.color === name ? 'ring-2 ring-white/60' : ''
                      }`}
                    />
                  ))}
                </div>
              )}

              <MenuItem
                icon="✦"
                label={isOpen ? 'Focus Open Group' : 'Manifest Reality'}
                onClick={run(() => onRestore(session.id))}
              />
              <MenuItem icon="⊕" label="Append Active Tab" onClick={run(() => onAppendTab(session.id))} />
              <MenuItem
                icon="⌁"
                label="Sever Group"
                hint="ungroups"
                disabled={!isOpen}
                title={isOpen ? '' : "This group isn't open in the browser"}
                onClick={run(() => onUngroup(session.id))}
              />
              <MenuItem
                icon="○"
                label="Collapse Cores"
                hint="closes tabs"
                disabled={!isOpen}
                title={isOpen ? '' : "This group isn't open in the browser"}
                onClick={run(() => onCloseGroup(session.id))}
              />

              <div className="my-1 border-t border-slate-800" />
              <MenuItem icon="⌫" label="Delete Workspace" danger onClick={run(() => onDelete(session.id))} />
            </div>
          )}
        </div>
      </div>

      {/* ── Drift banner ── */}
      {groupStatus?.drift && (
        <div className="mt-2 p-2 rounded-lg border border-amber-500/30 bg-amber-500/5 text-[10px] text-amber-200">
          Browser group changed (+{groupStatus.added.length} / −{groupStatus.removed.length}). Update saved version?
          <div className="flex gap-3 mt-1.5">
            <button onClick={() => onApplyDrift(session)} className="font-bold text-amber-300 hover:underline">Update</button>
            <button onClick={() => onDismissDrift(session)} className="text-slate-400 hover:underline">Ignore</button>
          </div>
        </div>
      )}

      {/* ── Saved tabs ── */}
      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-slate-900 space-y-1.5 animate-fade-in">
          {session.tabs?.map((tab) => (
            <div
              key={tab.id ?? tab.url}
              className="flex justify-between items-center group/tab bg-slate-950/40 px-2 py-1 rounded-lg border border-transparent hover:border-slate-900"
            >
              <span className="text-[10px] text-slate-400 truncate max-w-[78%] tracking-tight">
                {tab.title || tab.url}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); onRemoveTab(session.id, tab.url) }}
                className="text-red-400/70 hover:text-red-400 text-[9px] uppercase font-mono tracking-tighter opacity-0 group-hover/tab:opacity-100 transition-opacity"
              >
                Banish
              </button>
            </div>
          ))}
          {restores > 0 && (
            <span className="block text-[8px] text-amber-500/60 font-mono">⟳ {restores}x restored</span>
          )}
        </div>
      )}
    </div>
  )
}

export default SessionItem