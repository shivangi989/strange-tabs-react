import { useState, useCallback } from 'react'
import { chromeService } from '../services/chromeService'
import { SESSION_COLORS } from '../components/common/sessionColors'
import { supabase } from '../lib/supabase'
import {
  createSession, fetchSessions, renameSession, deleteSession,
  appendTabToSession, removeTabById, syncGroupDiff,
  enrichTabsWithAI, queueAIJob, fetchTabsNeedingIndex, getIndexStats,
  updateSessionGroupId, updateSessionColor, updateSessionFromBrowser
} from '../services/sessionService'

const chromeColorOf = (name) => SESSION_COLORS[name]?.chrome || 'orange'
// Chrome has 9 group colors, the popup has 5. Map back; return null if there is no match.
const sessionColorOf = (chromeColor) =>
  Object.keys(SESSION_COLORS).find(k => SESSION_COLORS[k].chrome === chromeColor) || null
const isIndexable = (url) => /^https?:\/\//.test(url || '')

export function useWorkspace(user, sessionRestoreCounts, notify) {
  const [sessions, setSessions] = useState([])
  const [cleanSlate, setCleanSlate] = useState(false)
  const [undoInfo, setUndoInfo] = useState(null)
  const [indexStats, setIndexStats] = useState({ total: 0, missing: 0 })

  const refreshIndexStats = useCallback(async () => {
    if (!user) return
    try { setIndexStats(await getIndexStats(user.id)) }
    catch (err) { console.error('[stats]', err.message) }
  }, [user])

  const syncWorkspaces = useCallback(async () => {
    if (!user) return
    try {
      const data = await fetchSessions(user.id)
      setSessions(data.map(s => ({
        id: s.id,
        title: s.title,
        date: new Date(s.created_at).toLocaleString(),
        tabCount: s.tabs?.length || 0,
        tabs: s.tabs || [],
        restoreCount: sessionRestoreCounts[s.id] || 0,
        color: s.color || 'orange',
        chrome_group_id: s.chrome_group_id ?? null
      })))
      refreshIndexStats()
    } catch (err) {
      console.error('Sync failed:', err.message)
    }
  }, [user, sessionRestoreCounts, refreshIndexStats])

  // Queue tabs for the background worker. If queueing fails, fall back to the popup.
  const runInBackground = async (tabs, sessionId) => {
    const indexable = tabs.filter(t => isIndexable(t.url))
    if (!indexable.length) return
    const { data: { session } } = await supabase.auth.getSession()
    const token = session?.access_token
    if (!token) return
    try {
      for (let i = 0; i < indexable.length; i += 15) {
        await queueAIJob(user.id, sessionId, indexable.slice(i, i + 15))
      }
      await chromeService.startBackgroundAI(token)
    } catch (err) {
      console.error('[ai] queue failed, running in popup', err)
      enrichTabsWithAI(indexable)
    }
  }

  // ── Save ──
  const handleSave = async (tabs) => {
    if (!tabs?.length) return
    try {
      const title = `Timeline Workspace ${sessions.length + 1}`
      const created = await createSession(user.id, {
        title,
        tabs: tabs.map(t => ({ url: t.url, title: t.title }))
      })

      const groupId = await chromeService.groupCurrentTabs(tabs.map(t => t.id), title, 'orange')
      if (groupId != null) await updateSessionGroupId(created.id, groupId)

      notify('Workspace Conjured! ✨')
      await syncWorkspaces()

      // read page text while the tabs still exist
      const withContent = await Promise.all(created.tabs.map(async (saved) => {
        const original = tabs.find(t => t.url === saved.url)
        const content = original?.id ? await chromeService.extractFromTab(original.id) : ''
        return { id: saved.id, title: saved.title, url: saved.url, content }
      }))
      await runInBackground(withContent, created.id)

      // close tabs only after their content is captured
      if (cleanSlate) chromeService.clearWorkspace(tabs.map(t => t.id))
    } catch (err) {
      console.error('Save Error:', err.message)
    }
  }

  // ── Restore (never opens the same group twice) ──
  const handleRestore = async (id) => {
    const session = sessions.find(s => s.id === id)
    if (!session) return
    const { groupId, reused } = await chromeService.restoreWorkspace(
      session.title, session.tabs, chromeColorOf(session.color), session.chrome_group_id
    )
    if (reused) { notify('Already open — jumped to it 🌀'); return }
    if (groupId != null) {
      await updateSessionGroupId(id, groupId)
      setSessions(prev => prev.map(s => s.id === id ? { ...s, chrome_group_id: groupId } : s))
    }
    notify('Portals Opened! 🌀')
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Banish this session forever?')) return
    await deleteSession(id)
    setSessions(prev => prev.filter(s => s.id !== id))
    notify('Erased from Reality! 🗑️')
  }

  const handleRename = async (id) => {
    const name = prompt('Rename this Portal:')
    if (!name) return
    const session = sessions.find(s => s.id === id)
    await renameSession(id, name)
    setSessions(prev => prev.map(s => s.id === id ? { ...s, title: name } : s))
    await chromeService.setGroupMeta(session?.chrome_group_id, { title: name })   // live group too
    notify('Renamed in the Multiverse ✨')
  }

  const handleColorChange = async (sessionId, color) => {
    const session = sessions.find(s => s.id === sessionId)
    await updateSessionColor(sessionId, color)
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, color } : s))
    await chromeService.setGroupMeta(session?.chrome_group_id, { color: chromeColorOf(color) })
  }

  const handleUngroup = async (id) => {
    const session = sessions.find(s => s.id === id)
    if (!session) return
    const ok = await chromeService.manipulateNativeGroup(session.tabs.map(t => t.url), 'ungroup', session.chrome_group_id)
    if (ok) notify('Magic Unbound! 🔓')
  }

  const handleCloseGroup = async (id) => {
    const session = sessions.find(s => s.id === id)
    if (!session) return
    const ok = await chromeService.manipulateNativeGroup(session.tabs.map(t => t.url), 'close', session.chrome_group_id)
    if (ok) notify('Mirror Dimension Cleared! 🧹')
  }

  // ── Append the active tab (also joins the live group and gets AI-indexed) ──
  const handleAppendCurrentTab = async (sessionId) => {
    const session = sessions.find(s => s.id === sessionId)
    if (!session) return
    const tab = await chromeService.getActiveTab()
    if (!tab?.url) return
    if (session.tabs.some(t => t.url === tab.url)) { notify('Already in this timeline'); return }
    try {
      const saved = await appendTabToSession(sessionId, tab.title, tab.url)
      if (session.chrome_group_id != null) await chromeService.addTabToGroup(tab.id, session.chrome_group_id)
      notify('Tab Binded to Portal! 📝')
      await syncWorkspaces()
      const content = await chromeService.extractFromTab(tab.id)
      await runInBackground([{ id: saved.id, title: saved.title, url: saved.url, content }], sessionId)
    } catch (err) {
      console.error('Append Error:', err.message)
    }
  }

  // ── Remove / undo (single-row operations, other tabs keep their AI data) ──
  const onRemoveTab = async (sessionId, url) => {
    const session = sessions.find(s => s.id === sessionId)
    const tab = session?.tabs.find(t => t.url === url)
    if (!tab) return
    try {
      await removeTabById(tab.id)
      setUndoInfo({ sessionId, tab })
      const updated = session.tabs.filter(t => t.id !== tab.id)
      setSessions(prev => prev.map(s =>
        s.id === sessionId ? { ...s, tabs: updated, tabCount: updated.length } : s))
      setTimeout(() => setUndoInfo(null), 5000)
    } catch (err) {
      console.error('Remove Error:', err.message)
    }
  }

  const handleUndo = async () => {
    if (!undoInfo) return
    const { sessionId, tab } = undoInfo
    try {
      const restored = await appendTabToSession(sessionId, tab.title, tab.url)
      setUndoInfo(null)
      await syncWorkspaces()
      await runInBackground([{ id: restored.id, title: restored.title, url: restored.url, content: '' }], sessionId)
      notify('Time Reversed! 🪄')
    } catch (err) {
      console.error('Undo Error:', err.message)
    }
  }

  // ── Browser → Strange Tabs (rename/recolor done while the popup was closed) ──
  const handleBrowserSync = async (chromeGroupId, title, color) => {
    const match = sessions.find(s => s.chrome_group_id === chromeGroupId)
    if (!match) return false
    const next = { title: title || match.title, color: sessionColorOf(color) || match.color }
    if (next.title === match.title && next.color === match.color) return false
    await updateSessionFromBrowser(match.id, next)
    setSessions(prev => prev.map(s => s.id === match.id ? { ...s, ...next } : s))
    return true
  }

  const drainBrowserUpdates = async () => {
    const updates = await chromeService.takePendingGroupUpdates()
    let changed = false
    for (const u of updates) {
      try {
        if (await handleBrowserSync(u.chromeGroupId, u.title, u.color)) changed = true
      } catch (err) {
        console.error('[sync]', err.message)
      }
    }
    if (changed) notify('Synced from browser ✦')
  }

  // ── Browser group gained/lost tabs → user confirms → saved session updated ──
  const applyGroupDrift = async (session, added, removed) => {
    try {
      const inserted = await syncGroupDiff(session.id, added, removed)
      await syncWorkspaces()
      const withContent = await Promise.all(inserted.map(async (row) => {
        const live = added.find(t => t.url === row.url)
        const content = live?.id ? await chromeService.extractFromTab(live.id) : ''
        return { id: row.id, title: row.title, url: row.url, content }
      }))
      await runInBackground(withContent, session.id)
      notify('Saved group updated ✦')
    } catch (err) {
      console.error('Drift apply failed:', err.message)
    }
  }

  // ── Index every tab that has no embedding yet ──
  const reindexMissing = async () => {
    try {
      const missing = await fetchTabsNeedingIndex(user.id)
      if (!missing.length) { notify('Everything is indexed ✦'); return }
      await runInBackground(missing, null)
      notify(`Indexing ${missing.length} tabs in background ✦`)
    } catch (err) {
      console.error('Reindex failed:', err.message)
    }
  }

  return {
    sessions, cleanSlate, setCleanSlate, undoInfo, indexStats,
    syncWorkspaces, handleSave, handleRestore, handleDelete, handleRename,
    handleColorChange, handleUngroup, handleCloseGroup, handleAppendCurrentTab,
    onRemoveTab, handleUndo, drainBrowserUpdates, applyGroupDrift, reindexMissing
  }
}