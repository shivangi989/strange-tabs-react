import { useState, useEffect, useCallback, useRef } from 'react'
import { chromeService } from '../services/chromeService'

const TRACKING_PARAM = /^(utm_|mc_|fbclid$|gclid$|igshid$|ref$|si$)/i

// Same page → same key, even if the URL differs cosmetically.
export function urlKey(raw = '') {
  try {
    const u = new URL(raw)
    const host = u.hostname.replace(/^www\./, '')
    const path = u.pathname.replace(/\/+$/, '') || '/'
    const params = [...u.searchParams.entries()]
      .filter(([k]) => !TRACKING_PARAM.test(k))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('&')
    return `${host}${path}${params ? `?${params}` : ''}`
  } catch {
    return raw
  }
}

const hostOf = (raw = '') => {
  try { return new URL(raw).hostname.replace(/^www\./, '') } catch { return raw }
}
const ignorable = (url) => !url || url.startsWith('chrome://newtab') || url === 'about:blank'

function diffGroup(savedTabs, liveTabs) {
  const saved = savedTabs.filter(t => !ignorable(t.url))
  const live = liveTabs.filter(t => !ignorable(t.url))
  const savedKeys = new Set(saved.map(t => urlKey(t.url)))
  const liveKeys = new Set(live.map(t => urlKey(t.url)))

  const unmatchedLive = live.filter(t => !savedKeys.has(urlKey(t.url)))
  const removed = saved.filter(t => !liveKeys.has(urlKey(t.url)))

  // A tab that navigated within the same site shows up as "one removed + one added".
  // Pair those off so ordinary browsing doesn't count as drift.
  const added = []
  for (const tab of unmatchedLive) {
    const i = removed.findIndex(r => hostOf(r.url) === hostOf(tab.url))
    if (i >= 0) removed.splice(i, 1)
    else added.push(tab)
  }
  return { added, removed }
}

const driftSignature = (added, removed) =>
  `+${added.map(t => urlKey(t.url)).sort().join('|')}-${removed.map(t => urlKey(t.url)).sort().join('|')}`

export function useGroupStatus(sessions, onApply) {
  const [status, setStatus] = useState({})
  const sessionsRef = useRef(sessions)
  const runId = useRef(0)
  const timer = useRef(null)

  // Declared first so the ref is current before the refresh effect below runs.
  useEffect(() => { sessionsRef.current = sessions }, [sessions])

  const refresh = useCallback(async () => {
    const id = ++runId.current
    const current = sessionsRef.current
    const openIds = await chromeService.getOpenGroupIds()
    const dismissed = await chromeService.getDismissed()
    const next = {}

    for (const s of current) {
      if (s.chrome_group_id == null || !openIds.has(s.chrome_group_id)) {
        next[s.id] = { isOpen: false }
        continue
      }
      const live = await chromeService.getGroupTabs(s.chrome_group_id)

      // Tabs still loading report unreliable URLs. Wait for the "complete" event.
      if (live.some(t => t.loading)) {
        next[s.id] = { isOpen: true, drift: false, added: [], removed: [] }
        continue
      }

      const savedKeySet = new Set(s.tabs.map(t => urlKey(t.url)))
      if (live.length && s.tabs.length && !live.some(t => savedKeySet.has(urlKey(t.url)))) {
        next[s.id] = { isOpen: false }   // stale id: browser restarted or link came from another device
        continue
      }
      
      const { added, removed } = diffGroup(s.tabs, live)
      const driftSig = driftSignature(added, removed)
      next[s.id] = {
        isOpen: true, added, removed, driftSig,
        drift: (added.length > 0 || removed.length > 0) && dismissed[s.id] !== driftSig
      }
    }

    if (id !== runId.current) return   // a newer refresh started; drop this stale result
    setStatus(next)
  }, [])

  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(refresh, 350)
  }, [refresh])

  // Refresh whenever saved sessions change
  useEffect(() => { if (sessions.length) refresh() }, [sessions, refresh])

  // Refresh when Chrome's tabs or groups change while the popup is open
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.tabGroups) return

    const onTabUpdated = (_tabId, info) => {
      if ('groupId' in info || 'url' in info || info.status === 'complete') schedule()
    }
    const subs = [
      [chrome.tabGroups.onCreated, schedule],
      [chrome.tabGroups.onRemoved, schedule],
      [chrome.tabGroups.onUpdated, schedule],
      [chrome.tabs.onUpdated, onTabUpdated],
      [chrome.tabs.onRemoved, schedule],
      [chrome.tabs.onAttached, schedule],
      [chrome.tabs.onDetached, schedule]
    ]
    subs.forEach(([ev, fn]) => ev.addListener(fn))
    return () => {
      clearTimeout(timer.current)
      subs.forEach(([ev, fn]) => ev.removeListener(fn))
    }
  }, [schedule])

  const applyDrift = async (session) => {
    const st = status[session.id]
    if (!st?.drift) return
    runId.current++   // invalidate any in-flight refresh that still has old data
    setStatus(prev => ({ ...prev, [session.id]: { ...prev[session.id], drift: false } }))
    await onApply(session, st.added, st.removed)
    schedule()
  }

  const dismissDrift = async (session) => {
    const st = status[session.id]
    runId.current++
    setStatus(prev => ({ ...prev, [session.id]: { ...prev[session.id], drift: false } }))
    await chromeService.setDismissed(session.id, st?.driftSig)
  }

  return { status, refresh: schedule, applyDrift, dismissDrift }
}