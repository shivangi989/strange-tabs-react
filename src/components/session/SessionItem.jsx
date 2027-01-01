import { useState, useEffect, useRef } from 'react'
import { SESSION_COLORS } from '../common/sessionColors'


const CHIPS = {
  saved: { label: 'Saved only', cls: 'text-slate-400 border-slate-700', tip: 'Not open in this browser right now' },
  open:  { label: '● Open', cls: 'text-emerald-400 border-emerald-500/40', tip: 'Open here and matches the saved version' },
  drift: { label: '● Out of sync', cls: 'text-amber-300 border-amber-500/40', tip: 'Open, but the browser group differs from the saved version' }
}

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
  session, groupStatus,
  onDelete, onRestore, onRename, onRemoveTab, onUngroup, onCloseGroup,
  onAppendTab, onColorChange, onApplyDrift, onDismissDrift, onRevertDrift, onOpenTab
}) => {
  const [isExpanded, setIsExpanded] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dropUp, setDropUp] = useState(false)
  const [showColors, setShowColors] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const menuRef = useRef(null)
  const [renaming, setRenaming] = useState(false)
const [draft, setDraft] = useState('')
const renameDone = useRef(false)
const startRename = () => { renameDone.current = false; setDraft(session.title); setRenaming(true) }
const commitRename = () => {
  if (renameDone.current) return
  renameDone.current = true
  setRenaming(false)
  const name = draft.trim()
  if (name && name !== session.title) onRename(session.id, name)
}
const cancelRename = () => { renameDone.current = true; setRenaming(false) }

  const color = SESSION_COLORS[session.color] || SESSION_COLORS.orange
  const isOpen = !!groupStatus?.isOpen
  const chip = CHIPS[groupStatus?.state || 'saved']
  const restores = session.restoreCount ?? 0

  useEffect(() => {
    if (!menuOpen) return
    const close = () => { setMenuOpen(false); setShowColors(false) }
    const onDown = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) close() }
    const onKey = (e) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const toggleMenu = () => {
    if (!menuOpen && menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect()
      setDropUp(window.innerHeight - rect.bottom < 300)   // open upwards near the bottom of the popup
    }
    setMenuOpen(v => !v)
    setShowColors(false)
  }

  const run = (fn) => () => { setMenuOpen(false); setShowColors(false); fn() }

  return (
    <div
      className={`group relative bg-slate-900/40 border border-slate-900 border-l-[3px] ${color.border} hover:bg-slate-900/60 rounded-xl p-3.5 transition-all shadow-sm ${
        isOpen ? 'ring-1 ring-emerald-400/30' : ''
      } ${menuOpen ? 'z-30' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer" onClick={() => setIsExpanded(v => !v)}>
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}`} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
{renaming ? (
  <input
    autoFocus
    value={draft}
    maxLength={60}
    onChange={(e) => setDraft(e.target.value)}
    onClick={(e) => e.stopPropagation()}
    onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') cancelRename() }}
    onBlur={commitRename}
    className="w-full bg-slate-950 border border-orange-500/50 rounded px-1.5 py-0.5 text-xs text-slate-100 focus:outline-none"
  />
) : (
  <h3 className="text-slate-200 font-bold text-xs truncate group-hover:text-orange-400/90 transition-colors tracking-wide">
    {session.title}
  </h3>
)}
              <span title={chip.tip} className={`shrink-0 px-1.5 py-px rounded-full border text-[8px] font-mono ${chip.cls}`}>
                {chip.label}
              </span>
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
            onClick={toggleMenu}
            className="w-7 h-7 flex items-center justify-center rounded-lg border border-orange-500/20 text-orange-400 hover:bg-orange-500/10 transition-colors"
          >
            ⋮
          </button>

          {menuOpen && (
            <div className={`absolute right-0 ${dropUp ? 'bottom-9' : 'top-9'} w-52 z-40 p-1.5 rounded-xl border border-orange-500/30 bg-slate-950/95 backdrop-blur shadow-[0_8px_30px_rgba(0,0,0,0.6)] animate-fade-in`}>
              <p className="px-3 pt-1 pb-1.5 text-[8px] font-bold tracking-[0.2em] text-orange-400">✧ SANCTUM COMMANDS</p>

              <MenuItem icon="✎" label="Rename Workspace" onClick={run(startRename)} />
              <MenuItem icon="◉" label="Change Portal Color" onClick={() => setShowColors(v => !v)} />
              {showColors && (
                <div className="flex flex-wrap gap-2 px-3 py-2">
                  {Object.entries(SESSION_COLORS).map(([name, { dot }]) => (
                    <button
                      key={name}
                      title={name}
                      onClick={() => { onColorChange(session.id, name); setMenuOpen(false); setShowColors(false) }}
                      className={`w-5 h-5 rounded-full ${dot} hover:scale-125 transition-transform ${session.color === name ? 'ring-2 ring-white/60' : ''}`}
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
                icon="⌁" label="Sever Group" hint="ungroups" disabled={!isOpen}
                title={isOpen ? '' : "This workspace isn't open in the browser"}
                onClick={run(() => onUngroup(session.id))}
              />
              <MenuItem
                icon="○" label="Collapse Cores" hint="closes tabs" disabled={!isOpen}
                title={isOpen ? '' : "This workspace isn't open in the browser"}
                onClick={run(() => onCloseGroup(session.id))}
              />

              <div className="my-1 border-t border-slate-800" />
              <MenuItem icon="⌫" label="Delete Workspace" danger onClick={run(() => setConfirmDelete(true))} />
            </div>
          )}
        </div>
      </div>

      {/* ── Delete confirmation ── */}
      {confirmDelete && (
        <div className="mt-2 p-2 rounded-lg border border-red-500/30 bg-red-500/5 text-[10px] text-red-200">
          Delete “{session.title}”?{isOpen ? ' It is open in your browser right now.' : ''}
          <div className="flex flex-wrap gap-3 mt-1.5">
            <button
              onClick={() => { setConfirmDelete(false); onDelete(session.id, { closeTabs: false }) }}
              className="font-bold text-red-300 hover:underline"
            >
              {isOpen ? 'Delete saved only' : 'Delete'}
            </button>
            {isOpen && (
              <button
                onClick={() => { setConfirmDelete(false); onDelete(session.id, { closeTabs: true }) }}
                className="font-bold text-red-300 hover:underline"
              >
                Delete + close tabs
              </button>
            )}
            <button onClick={() => setConfirmDelete(false)} className="text-slate-400 hover:underline">Cancel</button>
          </div>
        </div>
      )}

      {/* ── Out-of-sync banner ── */}
      {groupStatus?.drift && (
        <div className="mt-2 p-2 rounded-lg border border-amber-500/30 bg-amber-500/5 text-[10px] text-amber-200">
          The browser group differs: {groupStatus.added.length} new, {groupStatus.removed.length} missing.
          <div className="flex flex-wrap gap-3 mt-1.5">
            <button onClick={() => onApplyDrift(session)} title="Keep the browser's version" className="font-bold text-amber-300 hover:underline">Update saved</button>
            <button onClick={() => onRevertDrift(session)} title="Reopen missing tabs, ungroup extra ones" className="font-bold text-amber-300 hover:underline">Revert browser</button>
            <button onClick={() => onDismissDrift(session)} title="Hide this until something else changes" className="text-slate-400 hover:underline">Ignore</button>
          </div>
        </div>
      )}

      {/* ── Saved tabs ── */}
      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-slate-900 space-y-1.5 animate-fade-in">
          {session.tabs?.map((tab) => (
            <div
              key={tab.id ?? tab.url}
              onClick={() => onOpenTab(tab.url, groupStatus?.groupId)}
              title="Open or jump to this tab"
              className="flex justify-between items-center group/tab bg-slate-950/40 px-2 py-1.5 rounded-lg border border-transparent hover:border-orange-500/30 hover:bg-slate-900/60 cursor-pointer transition-colors"
            >
              <span className="text-[10px] text-slate-400 group-hover/tab:text-slate-200 truncate max-w-[78%] tracking-tight">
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
          {restores > 0 && <span className="block text-[8px] text-amber-500/60 font-mono">⟳ {restores}x restored</span>}
        </div>
      )}
    </div>
  )
}

export default SessionItem