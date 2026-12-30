/* global chrome */
const hasChrome = () => typeof chrome !== 'undefined' && !!chrome.tabs

export const chromeService = {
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

  openTab: (url) => { if (hasChrome()) chrome.tabs.create({ url }) },

  extractFromTab: (tabId) => new Promise((resolve) => {
    if (!hasChrome()) return resolve('')
    const timer = setTimeout(() => resolve(''), 4000)
    chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_CONTENT' }, (response) => {
      clearTimeout(timer)
      if (chrome.runtime.lastError) return resolve('')
      resolve(response?.content || '')
    })
  }),

  groupCurrentTabs: async (tabIds, title, color = 'orange') => {
    if (!hasChrome()) return null
    try {
      const groupId = await chrome.tabs.group({ tabIds })
      await chrome.tabGroups.update(groupId, { title, color })
      return groupId
    } catch (err) {
      console.error('[chrome] group failed', err)
      return null
    }
  },

  // Returns { groupId, reused }. If the saved group is still open it is focused, never duplicated.
  restoreWorkspace: async (title, sessionTabs, color = 'orange', existingGroupId = null) => {
    if (!hasChrome()) return { groupId: null, reused: false }

  const norm = (u = '') => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '')
    if (existingGroupId != null) {
      const live = await chromeService.getGroupTabs(existingGroupId)
      const wanted = new Set(sessionTabs.map(t => norm(t.url)))
      if (live.some(t => wanted.has(norm(t.url))) && await chromeService.focusGroup(existingGroupId)) {
        return { groupId: existingGroupId, reused: true }
      }
    }

    const current = await chrome.tabs.query({ currentWindow: true })
    const ids = []
    for (const s of sessionTabs) {
      const existing = current.find(t => t.url === s.url && t.groupId === -1 && !ids.includes(t.id))
      if (existing) ids.push(existing.id)
      else ids.push((await chrome.tabs.create({ url: s.url, active: false })).id)
    }
    if (!ids.length) return { groupId: null, reused: false }

    const groupId = await chrome.tabs.group({ tabIds: ids })
    await chrome.tabGroups.update(groupId, { title, color })
    return { groupId, reused: false }
  },

  focusGroup: async (groupId) => {
    if (!hasChrome() || groupId == null) return false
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
    if (!hasChrome()) return
    try { await chrome.tabs.group({ tabIds: [tabId], groupId }) } catch { /* group gone */ }
  },

  setGroupMeta: async (groupId, meta) => {
    if (!hasChrome() || groupId == null) return
    try { await chrome.tabGroups.update(groupId, meta) } catch { /* group gone */ }
  },

  getOpenGroupIds: async () => {
    if (!hasChrome() || !chrome.tabGroups) return new Set()
    const groups = await chrome.tabGroups.query({})
    return new Set(groups.map(g => g.id))
  },

getGroupTabs: async (groupId) => {
  if (!hasChrome()) return []
  try {
    const tabs = await chrome.tabs.query({ groupId })
    return tabs
      .map(t => ({
        id: t.id,
        url: t.url || t.pendingUrl || '',
        title: t.title,
        loading: t.status === 'loading'
      }))
      .filter(t => t.url && !t.url.startsWith('chrome://newtab') && t.url !== 'about:blank')
  } catch {
    return []
  }
},

  // Uses the real group when we know it; falls back to URL matching.
  manipulateNativeGroup: async (sessionUrls, action, groupId = null) => {
    if (!hasChrome()) return false
    let tabs = []
    if (groupId != null) {
      try { tabs = await chrome.tabs.query({ groupId }) } catch { tabs = [] }
    }
    if (!tabs.length) {
      const all = await chrome.tabs.query({ currentWindow: true })
      const wanted = new Set(sessionUrls)
      tabs = all.filter(t => wanted.has(t.url))
    }
    const ids = tabs.map(t => t.id)
    if (!ids.length) return false
    if (action === 'ungroup') await chrome.tabs.ungroup(ids)
    else if (action === 'close') await chrome.tabs.remove(ids)
    return true
  },

  clearWorkspace: async (tabIds) => {
    if (!hasChrome()) return
    await chrome.tabs.create({ url: 'chrome://newtab' })
    await chrome.tabs.remove(tabIds)
  },

  // Written by background.js while the popup was closed.
  takePendingGroupUpdates: async () => {
    if (!hasChrome()) return []
    const { pendingGroupUpdates = [] } = await chrome.storage.local.get('pendingGroupUpdates')
    if (pendingGroupUpdates.length) await chrome.storage.local.set({ pendingGroupUpdates: [] })
    return pendingGroupUpdates
  },

  getDismissed: async () => {
    if (!hasChrome()) return {}
    const { dismissedDrift = {} } = await chrome.storage.local.get('dismissedDrift')
    return dismissedDrift
  },
  setDismissed: async (sessionId, signature) => {
    const cur = await chromeService.getDismissed()
    await chrome.storage.local.set({ dismissedDrift: { ...cur, [sessionId]: signature } })
  },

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