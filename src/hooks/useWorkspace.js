import { useState, useEffect, useCallback } from 'react'
import { FEATURES } from '../config'
import { chromeService } from '../services/chromeService'
import { chromeColorOf, sessionColorFromChrome } from '../components/common/sessionColors'
import { urlKey } from '../utils/groupMatching'
import { supabase } from '../lib/supabase'
import {
  createSession, fetchSessions, renameSession, deleteSession,
  appendTabToSession, removeTabById, syncGroupDiff,
  enrichTabsWithAI, queueAIJob, fetchTabsNeedingIndex, getIndexStats,
  updateSessionColor, updateSessionFromBrowser
} from '../services/sessionService'

const isIndexable = (url) => /^https?:\/\//.test(url || '')
const FAIL = 'Something went wrong. Try again.'

export function useWorkspace(user, sessionRestoreCounts, notify) {
  const [sessions, setSessions] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [cleanSlate, setCleanSlate] = useState(false)
  const [undoInfo, setUndoInfo] = useState(null)
  const [indexStats, setIndexStats] = useState({ total: 0, missing: 0 })

  useEffect(() => {
    if (!user) { setSessions([]); setLoaded(false); setLoadError(false) }
  }, [user])

  const refreshIndexStats = useCallback(async () => {
    if (!user || !FEATURES.ai) return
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
        color: s.color || 'orange'
      })))
      setLoaded(true)
      setLoadError(false)
      refreshIndexStats()
    } catch (err) {
      console.error('Sync failed:', err.message)
      setLoadError(true)
    }
  }, [user, sessionRestoreCounts, refreshIndexStats])

  // which live Chrome group is this session right now? (null = not open here)
  const groupIdOf = async (sessionId) => {
    const { links } = await chromeService.getLinks(sessions)
    return links[sessionId] ?? null
  }

  // Queue for the background worker; does nothing while AI is off.
  const runInBackground = async (tabs, sessionId) => {
    if (!FEATURES.ai) return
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
        title, tabs: tabs.map(t => ({ url: t.url, title: t.title }))
      })

      const groupId = await chromeService.groupCurrentTabs(tabs.map(t => t.id), title, 'orange')
      if (groupId != null) await chromeService.setLinkHint(created.id, groupId)

      notify('Workspace Conjured! ✨')
      await syncWorkspaces()

      const withContent = await Promise.all(created.tabs.map(async (saved) => {
        const original = tabs.find(t => t.url === saved.url)
        const content = original?.id ? await chromeService.extractFromTab(original.id) : ''
        return { id: saved.id, title: saved.title, url: saved.url, content }
      }))
      await runInBackground(withContent, created.id)

      if (cleanSlate) chromeService.clearWorkspace(tabs.map(t => t.id))
    } catch (err) {
      console.error('Save Error:', err.message)
      notify(FAIL)
    }
  }

  // ── Import a group that already exists in the browser ──
  const importGroup = async (group) => {
    if (!group?.tabs?.length) return
    try {
      const created = await createSession(user.id, {
        title: group.title || `Imported Workspace ${sessions.length + 1}`,
        tabs: group.tabs.map(t => ({ url: t.url, title: t.title }))
      })
      const color = sessionColorFromChrome(group.color)
      if (color && color !== 'orange') await updateSessionColor(created.id, color)
      await chromeService.setLinkHint(created.id, group.id)
      notify('Group saved ✦')
      await syncWorkspaces()

      const withContent = await Promise.all(created.tabs.map(async (saved) => {
        const live = group.tabs.find(t => t.url === saved.url)
        const content = live?.id ? await chromeService.extractFromTab(live.id) : ''
        return { id: saved.id, title: saved.title, url: saved.url, content }
      }))
      await runInBackground(withContent, created.id)
    } catch (err) {
      console.error('Import Error:', err.message)
      notify(FAIL)
    }
  }

  // ── Restore. Returns true if it only focused an already-open group ──
  const handleRestore = async (id) => {
    const session = sessions.find(s => s.id === id)
    if (!session) return
    if (!session.tabs.length) { notify('This workspace has no tabs yet'); return }
    try {
      const linked = await groupIdOf(id)
      const { groupId, reused } = await chromeService.restoreWorkspace(
        session.title, session.tabs, chromeColorOf(session.color), linked
      )
      if (groupId != null) await chromeService.setLinkHint(id, groupId)
      notify(reused ? 'Already open — jumped to it 🌀' : 'Portals Opened! 🌀')
      return reused
    } catch (err) {
      console.error('Restore Error:', err.message)
      notify(FAIL)
    }
  }

  const handleDelete = async (id, { closeTabs = false } = {}) => {
    try {
      if (closeTabs) {
        const gid = await groupIdOf(id)
        if (gid != null) await chromeService.closeGroup(gid)
      }
      await deleteSession(id)
      await chromeService.clearLinkHint(id)
      await chromeService.clearDismissed(id)
      setSessions(prev => prev.filter(s => s.id !== id))
      notify('Erased from Reality! 🗑️')
    } catch (err) {
      console.error('Delete Error:', err.message)
      notify(FAIL)
    }
  }

  const handleRename = async (id, name) => {
    const clean = name?.trim()
    if (!clean) return
    try {
      await renameSession(id, clean)
      setSessions(prev => prev.map(s => s.id === id ? { ...s, title: clean } : s))
      await chromeService.setGroupMeta(await groupIdOf(id), { title: clean })
      notify('Renamed in the Multiverse ✨')
    } catch (err) {
      console.error('Rename Error:', err.message)
      notify(FAIL)
    }
  }

  const handleColorChange = async (sessionId, color) => {
    try {
      await updateSessionColor(sessionId, color)
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, color } : s))
      await chromeService.setGroupMeta(await groupIdOf(sessionId), { color: chromeColorOf(color) })
    } catch (err) {
      console.error('Color Error:', err.message)
      notify(FAIL)
    }
  }

  const handleUngroup = async (id) => {
    try {
      const gid = await groupIdOf(id)
      if (gid == null) { notify("This workspace isn't open in the browser"); return }
      await chromeService.ungroupGroup(gid)
      await chromeService.clearLinkHint(id)
      notify('Magic Unbound! 🔓')
    } catch (err) {
      console.error('Ungroup Error:', err.message)
      notify(FAIL)
    }
  }

  const handleCloseGroup = async (id) => {
    try {
      const gid = await groupIdOf(id)
      if (gid == null) { notify("This workspace isn't open in the browser"); return }
      await chromeService.closeGroup(gid)
      await chromeService.clearLinkHint(id)
      notify('Mirror Dimension Cleared! 🧹')
    } catch (err) {
      console.error('Close Error:', err.message)
      notify(FAIL)
    }
  }

  // ── Append the active tab (joins the live group) ──
  const handleAppendCurrentTab = async (sessionId) => {
    const session = sessions.find(s => s.id === sessionId)
    if (!session) return
    try {
      const tab = await chromeService.getActiveTab()
      if (!tab?.url) return
      if (session.tabs.some(t => urlKey(t.url) === urlKey(tab.url))) { notify('Already in this timeline'); return }
      const saved = await appendTabToSession(sessionId, tab.title, tab.url)
      await chromeService.addTabToGroup(tab.id, await groupIdOf(sessionId))
      notify('Tab Binded to Portal! 📝')
      await syncWorkspaces()
      const content = await chromeService.extractFromTab(tab.id)
      await runInBackground([{ id: saved.id, title: saved.title, url: saved.url, content }], sessionId)
    } catch (err) {
      console.error('Append Error:', err.message)
      notify(FAIL)
    }
  }

  // ── Banish / undo ──
  const onRemoveTab = async (sessionId, url) => {
    const session = sessions.find(s => s.id === sessionId)
    const tab = session?.tabs.find(t => t.url === url)
    if (!tab) return
    try {
      await removeTabById(tab.id)
      await chromeService.removeUrlFromGroup(await groupIdOf(sessionId), tab.url)
      setUndoInfo({ sessionId, tab })
      const updated = session.tabs.filter(t => t.id !== tab.id)
      setSessions(prev => prev.map(s =>
        s.id === sessionId ? { ...s, tabs: updated, tabCount: updated.length } : s))
      setTimeout(() => setUndoInfo(null), 5000)
    } catch (err) {
      console.error('Remove Error:', err.message)
      notify(FAIL)
    }
  }

  const handleUndo = async () => {
    if (!undoInfo) return
    const { sessionId, tab } = undoInfo
    try {
      const restored = await appendTabToSession(sessionId, tab.title, tab.url)
      await chromeService.addUrlToGroup(await groupIdOf(sessionId), tab.url)
      setUndoInfo(null)
      await syncWorkspaces()
      await runInBackground([{ id: restored.id, title: restored.title, url: restored.url, content: '' }], sessionId)
      notify('Time Reversed! 🪄')
    } catch (err) {
      console.error('Undo Error:', err.message)
      notify(FAIL)
    }
  }

  // ── Browser → saved: renames/recolors done while the popup was closed ──
  const drainBrowserUpdates = async () => {
    try {
      const updates = await chromeService.takePendingGroupUpdates()
      if (!updates.length) return
      const { links } = await chromeService.getLinks(sessions)
      const sessionOfGroup = Object.fromEntries(Object.entries(links).map(([sid, gid]) => [gid, sid]))
      let changed = false

      for (const gid of new Set(updates.map(u => u.chromeGroupId))) {
        const session = sessions.find(s => s.id === sessionOfGroup[gid])
        const meta = await chromeService.getGroupMeta(gid)
        if (!session || !meta) continue
        const next = {
          title: meta.title || session.title,
          color: sessionColorFromChrome(meta.color) || session.color
        }
        if (next.title === session.title && next.color === session.color) continue
        await updateSessionFromBrowser(session.id, next)
        setSessions(prev => prev.map(s => s.id === session.id ? { ...s, ...next } : s))
        changed = true
      }
      if (changed) notify('Synced from browser ✦')
    } catch (err) {
      console.error('[sync]', err.message)   // background housekeeping: no toast
    }
  }

  // ── Browser group gained/lost tabs ──
  const applyGroupDrift = async (session, added, removed) => {   // keep the browser's version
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
      console.error('Update failed:', err.message)
      notify(FAIL)
    }
  }

  const revertGroupDrift = async (session, st) => {   // make the browser match the saved version
    try {
      await chromeService.revertGroup(st.groupId, st.removed, st.added)
      notify('Browser group restored to saved version ✦')
    } catch (err) {
      console.error('Revert failed:', err.message)
      notify(FAIL)
    }
  }

  const reindexMissing = async () => {
    try {
      const missing = await fetchTabsNeedingIndex(user.id)
      if (!missing.length) { notify('Everything is indexed ✦'); return }
      await runInBackground(missing, null)
      notify(`Indexing ${missing.length} tabs in background ✦`)
    } catch (err) {
      console.error('Reindex failed:', err.message)
      notify(FAIL)
    }
  }

  return {
    sessions, loaded, loadError, cleanSlate, setCleanSlate, undoInfo, indexStats,
    syncWorkspaces, handleSave, importGroup, handleRestore, handleDelete, handleRename,
    handleColorChange, handleUngroup, handleCloseGroup, handleAppendCurrentTab,
    onRemoveTab, handleUndo, drainBrowserUpdates, applyGroupDrift, revertGroupDrift, reindexMissing
  }
}