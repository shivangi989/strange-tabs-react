import { useState, useEffect, useRef } from 'react'
import './App.css'
import { FEATURES } from './config'
import { supabase } from './lib/supabase'
import { chromeService } from './services/chromeService'
import { searchTabs, cleanOldJobs } from './services/sessionService'
import { useAnalytics } from './hooks/useAnalytics'
import { useWorkspace } from './hooks/useWorkspace'
import { useGroupStatus } from './hooks/useGroupStatus'
import Header from './components/layout/Header'
import SessionList from './components/session/SessionList'
import SessionSkeleton from './components/session/SessionSkeleton'
import UnsavedGroups from './components/session/UnsavedGroups'
import AuthUI from './components/auth/AuthUI'
import TabSelector from './components/tabs/TabSelector'
import Mystics from './components/common/Mystics'
import Onboarding from './components/common/Onboarding'
import EyeOfAgamotto from './components/common/EyeOfAgamotto'
import StrangeSearch from './components/search/StrangeSearch'

function App() {
  const [user, setUser] = useState(null)
  const [recovering, setRecovering] = useState(false)   // true between "reset code accepted" and "new password set"
  const [loading, setLoading] = useState(true)
  const [notification, setNotification] = useState('')
  const [onboarded, setOnboarded] = useState(true)
  const [showSelector, setShowSelector] = useState(false)
  const [availableTabs, setAvailableTabs] = useState([])
  const [selectedTabs, setSelectedTabs] = useState([])
  const drained = useRef(false)

  // During a password reset the session exists but the user must not see the dashboard yet.
  const activeUser = recovering ? null : user

  const { stats, trackSave, trackRestore } = useAnalytics()

  const notify = (msg) => {
    setNotification(msg)
    setTimeout(() => setNotification(''), 3000)
  }

  const workspace = useWorkspace(activeUser, stats.sessionRestoreCounts, notify)
  const groups = useGroupStatus(workspace.sessions, {
    enabled: workspace.loaded,
    onApply: workspace.applyGroupDrift,
    onRevert: workspace.revertGroupDrift
  })

  // ── Auth ──
  useEffect(() => {
    const init = async () => {
      const { data } = await supabase.auth.getSession()
      setUser(data.session?.user ?? null)
      chromeService.storeAuthToken(FEATURES.ai ? data.session?.access_token : null)
      setLoading(false)
    }
    init()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      if (event === 'SIGNED_OUT') { setRecovering(false); chromeService.clearAccountData() }
      setUser(session?.user ?? null)
      chromeService.storeAuthToken(FEATURES.ai ? session?.access_token : null)
    })
    return () => subscription.unsubscribe()
  }, [])

  // ── On login ──
  useEffect(() => {
    drained.current = false
    if (!activeUser) return
    workspace.syncWorkspaces()
    chromeService.isOnboarded().then(setOnboarded)
    if (FEATURES.ai) {
      cleanOldJobs().catch(() => {})
      supabase.auth.getSession().then(({ data }) => {
        if (data.session) chromeService.startBackgroundAI(data.session.access_token)
      })
    }
  }, [activeUser?.id])

  // ── Once sessions are loaded: apply renames/recolors done in the browser while the popup was closed ──
  useEffect(() => {
    if (!activeUser || drained.current || !workspace.loaded) return
    drained.current = true
    workspace.drainBrowserUpdates()
  }, [activeUser?.id, workspace.loaded])

  const openSelector = async () => {
    const tabs = await chromeService.getAvailableTabs()
    setAvailableTabs(tabs)
    setSelectedTabs(tabs.map(t => t.id))
    setShowSelector(true)
  }

  if (loading) return (
    <div className="w-[350px] h-[550px] bg-slate-950 border border-orange-500/20 flex items-center justify-center text-orange-400 font-mono tracking-widest text-xs">
      CONSULTING THE SANCTUM...
    </div>
  )

  return (
    <div className="w-[350px] h-[550px] bg-slate-950 text-white font-sans flex flex-col relative overflow-hidden border border-orange-500/10">
      <Mystics />
      <Header />

      {notification && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-linear-to-r from-orange-600 to-amber-600 text-[10px] uppercase tracking-widest font-bold px-4 py-1.5 rounded-full z-50 shadow-[0_0_15px_rgba(249,115,22,0.4)] sanctum-notify">
          {notification}
        </div>
      )}

      <div className="flex-1 p-4 overflow-y-auto custom-scrollbar relative z-10">
        {!activeUser ? (
          <div className="flex flex-col items-center justify-center text-center py-6">
            <div className="relative flex items-center justify-center mb-6">
              <EyeOfAgamotto onClick={() => {}} />
            </div>
            <h2 className="text-base font-bold text-orange-400 tracking-wider mb-2">
              {recovering ? 'Reforge Your Passphrase' : 'Identify Yourself, Sorcerer'}
            </h2>
            <p className="text-[11px] text-slate-400 mb-6 px-2 leading-relaxed">
              {recovering
                ? 'Your code was accepted. Choose a new passphrase to finish.'
                : 'Your digital relics cannot be synced across the multiverse without an established identity. Bind your tabs to your spirit.'}
            </p>
            <AuthUI recovering={recovering} onRecoveryDone={() => setRecovering(false)} notify={notify} />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-4 p-2.5 bg-slate-900/40 rounded-xl border border-slate-800/80">
              <span className="text-[10px] font-mono text-slate-400 truncate w-40">{activeUser.email}</span>
              <button onClick={() => supabase.auth.signOut()} className="text-[10px] text-red-400/80 hover:text-red-400 font-bold uppercase tracking-wider transition-colors">
                Banish Session
              </button>
            </div>

            <button onClick={openSelector} className="w-full bg-linear-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 py-3 rounded-xl mb-4 font-bold text-xs uppercase tracking-widest transition-all shadow-[0_0_15px_rgba(249,115,22,0.15)] active:scale-[0.98] conjure-btn">
              Conjure Workspace
            </button>

            {!onboarded && workspace.loaded && (
              <Onboarding onDone={() => { chromeService.setOnboarded(); setOnboarded(true) }} />
            )}

            <UnsavedGroups groups={groups.unlinkedGroups} onImport={workspace.importGroup} />

            <div className="flex items-center justify-between px-3 py-2 mb-4 bg-slate-900/10 rounded-lg border border-slate-800/30">
              <span className="text-[9px] text-slate-500 uppercase font-medium tracking-wide">Clean Slate Protocol</span>
              <button onClick={() => workspace.setCleanSlate(!workspace.cleanSlate)} className={`w-7 h-3.5 rounded-full transition-colors ${workspace.cleanSlate ? 'bg-orange-500' : 'bg-slate-800'} relative`}>
                <div className={`absolute top-0.5 w-2.5 h-2.5 bg-white rounded-full transition-all ${workspace.cleanSlate ? 'left-4' : 'left-0.5'}`} />
              </button>
            </div>

            {workspace.undoInfo && (
              <div className="mb-4 p-2 bg-orange-950/20 border border-orange-500/20 rounded-xl flex justify-between items-center">
                <span className="text-[10px] text-slate-400 italic">A tab was banished from the scroll...</span>
                <button onClick={workspace.handleUndo} className="text-orange-400 text-[10px] font-bold tracking-wider hover:underline">REVERSE TIME</button>
              </div>
            )}

            {FEATURES.ai && workspace.indexStats.missing > 0 && (
              <div className="mb-3 p-2 rounded-xl border border-amber-500/30 bg-amber-500/5 text-[10px] text-amber-200 flex items-center justify-between gap-2">
                <span>{workspace.indexStats.missing} of {workspace.indexStats.total} tabs aren't searchable yet</span>
                <button onClick={workspace.reindexMissing} className="font-bold text-amber-300 hover:underline shrink-0">Index now</button>
              </div>
            )}

            <StrangeSearch
              showModes={FEATURES.ai}
              onSearch={(q, mode) => searchTabs(q, activeUser.id, FEATURES.ai ? mode : 'keyword')}
              onOpenTab={(url) => chromeService.focusOrOpen(url)}
            />

            {workspace.loadError ? (
              <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/5 text-[10px] text-red-200">
                Couldn't load your workspaces. Check your connection.
                <button onClick={workspace.syncWorkspaces} className="ml-2 font-bold text-red-300 hover:underline">Retry</button>
              </div>
            ) : !workspace.loaded ? (
              <SessionSkeleton />
            ) : (
              <SessionList
                sessions={workspace.sessions}
                groupStatus={groups.status}
                onDelete={workspace.handleDelete}
                onRestore={async (id) => {
                  const reused = await workspace.handleRestore(id)
                  if (reused === false) trackRestore(id)   // count real restores, not "focus"
                }}
                onRename={workspace.handleRename}
                onRemoveTab={workspace.onRemoveTab}
                onUngroup={workspace.handleUngroup}
                onCloseGroup={workspace.handleCloseGroup}
                onAppendTab={workspace.handleAppendCurrentTab}
                onColorChange={workspace.handleColorChange}
                onApplyDrift={groups.applyDrift}
                onRevertDrift={groups.revertDrift}
                onDismissDrift={groups.dismissDrift}
                onOpenTab={(url, groupId) => chromeService.focusOrOpen(url, groupId)}
              />
            )}

            {showSelector && (
              <TabSelector
                tabs={availableTabs}
                selected={selectedTabs}
                setSelected={setSelectedTabs}
                onClose={() => setShowSelector(false)}
                onSave={() => {
                  const filtered = availableTabs.filter(t => selectedTabs.includes(t.id))
                  workspace.handleSave(filtered)
                  trackSave()
                  setShowSelector(false)
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default App