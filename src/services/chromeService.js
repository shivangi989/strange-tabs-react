/* global chrome */
import { FEATURES } from '../config'
import { urlKey, matchGroups } from '../utils/groupMatching'

const hasChrome = () => typeof chrome !== 'undefined' && !!chrome.tabs
const hasGroups = () => hasChrome() && !!chrome.tabGroups
// storage.session is wiped on browser restart, which is exactly how long group IDs stay valid
const sessionStore = () => (hasChrome() && chrome.storage?.session) || null
const tabUrl = (t) => t.url || t.pendingUrl || ''

export const chromeService = {
  // ───────── tabs ─────────
  getAvailableTabs: async () => {
    if (!hasChrome()) return []
    const tabs = await chrome.tabs.query({ currentWindow: true, pinned: false })
    return tabs.filter(t => t.groupId === -1 || !t.groupId)
  },

  getActiveTab: async () => {
    if (!hasChrome()) return null
    const [tab] = await chrome.tabs.query({ currentWindow: true, active: true })
    return tab || null
  },

extractFromTab: (tabId) => new Promise((resolve) => {
  if (!FEATURES.ai || !hasChrome()) return resolve('')
  const timer = setTimeout(() => resolve(''), 4000)
  chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_CONTENT' }, (response) => {
    clearTimeout(timer)
    if (chrome.runtime.lastError) return resolve('')
    resolve(response?.content || '')
  })
}),

  // Jump to an open tab with this URL (preferring the given group), else open it.
  focusOrOpen: async (url, preferGroupId = null) => {
    if (!hasChrome() || !url) return
    const key = urlKey(url)
    const all = await chrome.tabs.query({})
    const matches = all.filter(t => urlKey(tabUrl(t)) === key)
    const pick = (preferGroupId != null && matches.find(t => t.groupId === preferGroupId)) || matches[0]
    if (pick) {
      await chrome.tabs.update(pick.id, { active: true })
      await chrome.windows.update(pick.windowId, { focused: true })
      return
    }
    const created = await chrome.tabs.create({ url })
    if (preferGroupId != null) {
      try { await chrome.tabs.group({ tabIds: [created.id], groupId: preferGroupId }) } catch { /* group gone */ }
    }
  },

  // ───────── groups ─────────
  groupCurrentTabs: async (tabIds, title, color = 'orange') => {
    if (!hasGroups()) return null
    try {
      const groupId = await chrome.tabs.group({ tabIds })
      await chrome.tabGroups.update(groupId, { title, color })
      return groupId
    } catch (err) {
      console.error('[chrome] group failed', err)
      return null
    }
  },

  // linkedGroupId comes from getLinks(). If that group is open we only focus it.
  restoreWorkspace: async (title, sessionTabs, color = 'orange', linkedGroupId = null) => {
    if (!hasGroups()) return { groupId: null, reused: false }

    if (linkedGroupId != null && await chromeService.focusGroup(linkedGroupId)) {
      return { groupId: linkedGroupId, reused: true }
    }

    const current = await chrome.tabs.query({ currentWindow: true })
    const used = new Set()
    const ids = []
    for (const s of sessionTabs) {
      if (!s.url) continue
      const key = urlKey(s.url)
      const existing = current.find(t =>
        t.groupId === -1 && !t.pinned && !used.has(t.id) && urlKey(tabUrl(t)) === key)
      if (existing) { used.add(existing.id); ids.push(existing.id) }
      else ids.push((await chrome.tabs.create({ url: s.url, active: false })).id)
    }
    if (!ids.length) return { groupId: null, reused: false }

    const groupId = await chrome.tabs.group({ tabIds: ids })
    await chrome.tabGroups.update(groupId, { title, color })
    return { groupId, reused: false }
  },

  focusGroup: async (groupId) => {
    if (!hasGroups() || groupId == null) return false
    try {
      const tabs = await chrome.tabs.query({ groupId })
      if (!tabs.length) return false
      await chrome.tabGroups.update(groupId, { collapsed: false })
      await chrome.tabs.update(tabs[0].id, { active: true })
      await chrome.windows.update(tabs[0].windowId, { focused: true })
      return true
    } catch {
      return false
    }
  },

  addTabToGroup: async (tabId, groupId) => {
    if (!hasGroups() || groupId == null) return
    try { await chrome.tabs.group({ tabIds: [tabId], groupId }) } catch { /* group gone */ }
  },

  setGroupMeta: async (groupId, meta) => {
    if (!hasGroups() || groupId == null) return
    try { await chrome.tabGroups.update(groupId, meta) } catch { /* group gone */ }
  },

  getGroupMeta: async (groupId) => {
    if (!hasGroups() || groupId == null) return null
    try {
      const g = await chrome.tabGroups.get(groupId)
      return { title: g.title || '', color: g.color }
    } catch {
      return null
    }
  },

  ungroupGroup: async (groupId) => {
    if (!hasGroups() || groupId == null) return false
    const tabs = await chrome.tabs.query({ groupId })
    if (!tabs.length) return false
    await chrome.tabs.ungroup(tabs.map(t => t.id))
    return true
  },

  closeGroup: async (groupId) => {
    if (!hasGroups() || groupId == null) return false
    const tabs = await chrome.tabs.query({ groupId })
    if (!tabs.length) return false
    // never leave a window empty (that would close the window)
    const windowTabs = await chrome.tabs.query({ windowId: tabs[0].windowId })
    if (windowTabs.length === tabs.length) {
      await chrome.tabs.create({ windowId: tabs[0].windowId, url: 'chrome://newtab' })
    }
    await chrome.tabs.remove(tabs.map(t => t.id))
    return true
  },

  // Make the live group match the saved version: reopen missing tabs, ungroup extra ones (they stay open).
  revertGroup: async (groupId, missingSavedTabs, extraLiveTabs) => {
    if (!hasGroups() || groupId == null) return
    const extraIds = extraLiveTabs.map(t => t.id).filter(Boolean)
    if (extraIds.length) await chrome.tabs.ungroup(extraIds)
    let windowId
    try { windowId = (await chrome.tabGroups.get(groupId)).windowId } catch { return }
    for (const t of missingSavedTabs) {
      const tab = await chrome.tabs.create({ url: t.url, active: false, windowId })
      await chrome.tabs.group({ tabIds: [tab.id], groupId })
    }
  },

  // Used when a tab is removed from / restored to a saved session while its group is open.
  removeUrlFromGroup: async (groupId, url) => {
    if (!hasGroups() || groupId == null) return
    const key = urlKey(url)
    const tabs = await chrome.tabs.query({ groupId })
    const ids = tabs.filter(t => urlKey(tabUrl(t)) === key).map(t => t.id)
    if (ids.length) await chrome.tabs.ungroup(ids)
  },

  addUrlToGroup: async (groupId, url) => {
    if (!hasGroups() || groupId == null) return
    const key = urlKey(url)
    const tabs = await chrome.tabs.query({})
    const t = tabs.find(x => x.groupId === -1 && urlKey(tabUrl(x)) === key)
    if (t) await chrome.tabs.group({ tabIds: [t.id], groupId })
  },

  clearWorkspace: async (tabIds) => {
    if (!hasChrome()) return
    await chrome.tabs.create({ url: 'chrome://newtab' })
    await chrome.tabs.remove(tabIds)
  },

  // ───────── linking sessions to live groups ─────────
  snapshotGroups: async () => {
    if (!hasGroups()) return []
    const [groups, tabs] = await Promise.all([chrome.tabGroups.query({}), chrome.tabs.query({})])
    return groups.map(g => ({
      id: g.id,
      title: g.title || '',
      color: g.color,
      tabs: tabs
        .filter(t => t.groupId === g.id)
        .map(t => ({ id: t.id, url: tabUrl(t), title: t.title, loading: t.status === 'loading' }))
    }))
  },

  getLinkHints: async () => {
    const store = sessionStore()
    if (!store) return {}
    const { groupLinks = {} } = await store.get('groupLinks')
    return groupLinks
  },

  saveLinkHints: async (links, evaluatedIds) => {
    const store = sessionStore()
    if (!store) return
    const { groupLinks = {} } = await store.get('groupLinks')
    for (const id of evaluatedIds) {
      if (links[id] !== undefined) groupLinks[id] = links[id]
      else delete groupLinks[id]
    }
    await store.set({ groupLinks })
  },

  setLinkHint: async (sessionId, groupId) => {
    const store = sessionStore()
    if (!store) return
    const { groupLinks = {} } = await store.get('groupLinks')
    groupLinks[sessionId] = groupId
    await store.set({ groupLinks })
  },

  clearLinkHint: async (sessionId) => {
    const store = sessionStore()
    if (!store) return
    const { groupLinks = {} } = await store.get('groupLinks')
    delete groupLinks[sessionId]
    await store.set({ groupLinks })
  },

  // The one question the whole app asks: which live group is this session right now?
  getLinks: async (sessions) => {
    const [groups, hints] = await Promise.all([chromeService.snapshotGroups(), chromeService.getLinkHints()])
    const links = matchGroups(sessions, groups, hints)
    await chromeService.saveLinkHints(links, sessions.map(s => s.id))
    return { links, groups }
  },

  // Calls cb (unthrottled) whenever tabs or groups change. Returns an unsubscribe function.
  onBrowserChange: (cb) => {
    if (!hasGroups()) return () => {}
    const onTabUpdated = (_id, info) => {
      if ('groupId' in info || 'url' in info || info.status === 'complete') cb()
    }
    const subs = [
      [chrome.tabGroups.onCreated, cb], [chrome.tabGroups.onRemoved, cb], [chrome.tabGroups.onUpdated, cb],
      [chrome.tabs.onUpdated, onTabUpdated], [chrome.tabs.onRemoved, cb],
      [chrome.tabs.onAttached, cb], [chrome.tabs.onDetached, cb]
    ]
    subs.forEach(([ev, fn]) => ev.addListener(fn))
    return () => subs.forEach(([ev, fn]) => ev.removeListener(fn))
  },

  // Written by background.js while the popup was closed
  takePendingGroupUpdates: async () => {
    if (!hasChrome()) return []
    const { pendingGroupUpdates = [] } = await chrome.storage.local.get('pendingGroupUpdates')
    if (pendingGroupUpdates.length) await chrome.storage.local.set({ pendingGroupUpdates: [] })
    return pendingGroupUpdates
  },

  // ───────── "Ignore" memory ─────────
  getDismissed: async () => {
    if (!hasChrome()) return {}
    const { dismissedDrift = {} } = await chrome.storage.local.get('dismissedDrift')
    return dismissedDrift
  },
  setDismissed: async (sessionId, signature) => {
    const cur = await chromeService.getDismissed()
    await chrome.storage.local.set({ dismissedDrift: { ...cur, [sessionId]: signature } })
  },
 clearDismissed: async (sessionId) => {
    const cur = await chromeService.getDismissed()
    if (!(sessionId in cur)) return
    delete cur[sessionId]
    await chrome.storage.local.set({ dismissedDrift: cur })
  },                                    // ← comma here

  // ───────── first-run flag ─────────
  isOnboarded: async () => {
    if (!hasChrome()) return true
    const { onboardingDone } = await chrome.storage.local.get('onboardingDone')
    return !!onboardingDone
  },
  setOnboarded: () => { if (hasChrome()) chrome.storage.local.set({ onboardingDone: true }) },

  // called on sign-out so the next account on this browser starts clean
  clearAccountData: async () => {
    if (!hasChrome()) return
    await chrome.storage.local.remove(['pendingGroupUpdates', 'dismissedDrift', 'supabaseAccessToken'])
    if (chrome.storage.session) await chrome.storage.session.remove('groupLinks')
  },

  // 

  // ───────── auth token for the background worker ─────────
  storeAuthToken: (token) => {
    if (!hasChrome()) return
    if (token) chrome.storage.local.set({ supabaseAccessToken: token })
    else chrome.storage.local.remove('supabaseAccessToken')
  },
  startBackgroundAI: async (token) => {
    if (!hasChrome() || !token) return
    await chrome.storage.local.set({ supabaseAccessToken: token })
    chrome.runtime.sendMessage({ type: 'PROCESS_AI_JOBS', accessToken: token }, () => void chrome.runtime.lastError)
  }
}