import { useState, useEffect, useCallback, useRef } from 'react'
import { chromeService } from '../services/chromeService'
import { urlKey, hostOfUrl, isIgnorableUrl } from '../utils/groupMatching'

function diffGroup(savedTabs, liveTabs) {
  const saved = savedTabs.filter(t => !isIgnorableUrl(t.url))
  const live = liveTabs.filter(t => !isIgnorableUrl(t.url))
  const savedKeys = new Set(saved.map(t => urlKey(t.url)))
  const liveKeys = new Set(live.map(t => urlKey(t.url)))

  const unmatchedLive = live.filter(t => !savedKeys.has(urlKey(t.url)))
  const removed = saved.filter(t => !liveKeys.has(urlKey(t.url)))

  // browsing within a site shows up as "one removed + one added": pair those off
  const added = []
  for (const tab of unmatchedLive) {
    const i = removed.findIndex(r => hostOfUrl(r.url) === hostOfUrl(tab.url))
    if (i >= 0) removed.splice(i, 1)
    else added.push(tab)
  }
  return { added, removed }
}

const signature = (added, removed) =>
  `+${added.map(t => urlKey(t.url)).sort().join('|')}-${removed.map(t => urlKey(t.url)).sort().join('|')}`

export function useGroupStatus(sessions, { enabled = true, onApply, onRevert } = {}) {
  const [status, setStatus] = useState({})
  const [unlinkedGroups, setUnlinkedGroups] = useState([])
  const sessionsRef = useRef(sessions)
  const runId = useRef(0)
  const timer = useRef(null)

  useEffect(() => { sessionsRef.current = sessions }, [sessions])

  const refresh = useCallback(async () => {
    const id = ++runId.current
    const current = sessionsRef.current
    const { links, groups } = await chromeService.getLinks(current)
    const dismissed = await chromeService.getDismissed()
    const byId = new Map(groups.map(g => [g.id, g]))
    const next = {}

    for (const s of current) {
      const gid = links[s.id]
      const group = gid !== undefined ? byId.get(gid) : null
      if (!group) { next[s.id] = { state: 'saved', isOpen: false }; continue }

      // tabs still loading report unreliable URLs; wait for them
      if (group.tabs.some(t => t.loading)) {
        next[s.id] = { state: 'open', isOpen: true, groupId: gid, drift: false, added: [], removed: [] }
        continue
      }

      const { added, removed } = diffGroup(s.tabs, group.tabs)
      const hasDiff = added.length > 0 || removed.length > 0
      const driftSig = signature(added, removed)
      if (!hasDiff && dismissed[s.id]) chromeService.clearDismissed(s.id)

      next[s.id] = {
        state: hasDiff ? 'drift' : 'open',
        isOpen: true, groupId: gid, added, removed, driftSig,
        drift: hasDiff && dismissed[s.id] !== driftSig
      }
    }

    const linked = new Set(Object.values(links))
    const unlinked = groups
      .filter(g => !linked.has(g.id))
      .map(g => ({ id: g.id, title: g.title, color: g.color, tabs: g.tabs.filter(t => !isIgnorableUrl(t.url)) }))
      .filter(g => g.tabs.length > 0)

    if (id !== runId.current) return   // a newer refresh started; drop this stale result
    setStatus(next)
    setUnlinkedGroups(unlinked)
  }, [])

  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(refresh, 350)
  }, [refresh])

  useEffect(() => { if (enabled) refresh() }, [sessions, enabled, refresh])

  useEffect(() => {
    if (!enabled) return
    const off = chromeService.onBrowserChange(schedule)
    return () => { clearTimeout(timer.current); off() }
  }, [enabled, schedule])

  const hideBanner = (sessionId) => {
    runId.current++   // invalidate any in-flight refresh that still has old data
    setStatus(prev => ({ ...prev, [sessionId]: { ...prev[sessionId], drift: false } }))
  }

  const applyDrift = async (session) => {
    const st = status[session.id]
    if (!st?.drift) return
    hideBanner(session.id)
    await onApply(session, st.added, st.removed)
    schedule()
  }

  const revertDrift = async (session) => {
    const st = status[session.id]
    if (!st?.drift) return
    hideBanner(session.id)
    await onRevert(session, st)
    schedule()
  }

  const dismissDrift = async (session) => {
    const st = status[session.id]
    hideBanner(session.id)
    await chromeService.setDismissed(session.id, st?.driftSig)
  }

  return { status, unlinkedGroups, refresh: schedule, applyDrift, revertDrift, dismissDrift }
}