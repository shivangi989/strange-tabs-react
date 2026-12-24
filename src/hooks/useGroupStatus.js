import { useState, useEffect, useCallback } from 'react'
import { chromeService } from '../services/chromeService'

const norm = (u) => (u || '').replace(/#.*$/, '').replace(/\/$/, '')
const sigOf = (tabs) => tabs.map(t => norm(t.url)).sort().join('|')

export function useGroupStatus(sessions, onApply) {
  const [status, setStatus] = useState({})

  const refresh = useCallback(async () => {
    const openIds = await chromeService.getOpenGroupIds()
    const dismissed = await chromeService.getDismissed()
    const next = {}

    for (const s of sessions) {
      if (s.chrome_group_id == null || !openIds.has(s.chrome_group_id)) {
        next[s.id] = { isOpen: false }
        continue
      }
      const live = await chromeService.getGroupTabs(s.chrome_group_id)
      const savedSet = new Set(s.tabs.map(t => norm(t.url)))
      const liveSet = new Set(live.map(t => norm(t.url)))
      const added = live.filter(t => !savedSet.has(norm(t.url)))
      const removed = s.tabs.filter(t => !liveSet.has(norm(t.url)))
      const liveSig = sigOf(live)

      next[s.id] = {
        isOpen: true, added, removed, liveSig,
        drift: (added.length > 0 || removed.length > 0) && dismissed[s.id] !== liveSig
      }
    }
    setStatus(next)
  }, [sessions])

  useEffect(() => { if (sessions.length) refresh() }, [sessions, refresh])

  const applyDrift = async (session) => {
    const st = status[session.id]
    if (!st) return
    await onApply(session, st.added, st.removed)
    refresh()
  }

  const dismissDrift = async (session) => {
    await chromeService.setDismissed(session.id, status[session.id]?.liveSig)
    refresh()
  }

  return { status, refresh, applyDrift, dismissDrift }
}