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

const hostOfKey = (key) => key.split(/[/?]/)[0]
export const hostOfUrl = (url) => hostOfKey(urlKey(url))
export const isIgnorableUrl = (url) => !url || url.startsWith('chrome://newtab') || url === 'about:blank'
const norm = (s = '') => s.trim().toLowerCase()

/**
 * Decide which live Chrome group (if any) each saved session is currently showing.
 * Each session gets at most one group and each group at most one session.
 *   sessions:   [{ id, title, tabs: [{ url }] }]
 *   liveGroups: [{ id, title, tabs: [{ url }] }]
 *   hints:      { [sessionId]: groupId }   (groups we created ourselves this browser run)
 * Returns { [sessionId]: groupId }
 */
export function matchGroups(sessions, liveGroups, hints = {}) {
  const candidates = []

  for (const s of sessions) {
    const savedKeys = s.tabs.filter(t => !isIgnorableUrl(t.url)).map(t => urlKey(t.url))
    const saved = new Set(savedKeys)
    const savedHosts = new Set(savedKeys.map(hostOfKey))

    for (const g of liveGroups) {
      const liveKeys = g.tabs.filter(t => !isIgnorableUrl(t.url)).map(t => urlKey(t.url))
      if (!liveKeys.length) continue
      const live = new Set(liveKeys)

      const titleMatch = !!g.title && norm(g.title) === norm(s.title)
      const hinted = hints[s.id] === g.id

      let overlap = 0
      for (const k of saved) if (live.has(k)) overlap++

      let score
      if (overlap > 0) {
        const union = saved.size + live.size - overlap
        const jaccard = overlap / union
        const containment = overlap / Math.min(saved.size, live.size)
        if (containment < 0.5) continue
        if (jaccard < 0.3 && !titleMatch && !hinted) continue   // a big unrelated group that happens to share 1-2 pages
        score = overlap * 10 + jaccard
      } else {
        // Pages may have redirected (/problem → /problem/description). Fall back to name + same site.
        const sharedHost = liveKeys.some(k => savedHosts.has(hostOfKey(k)))
        if (!(titleMatch && sharedHost)) continue
        score = 4
      }
      if (titleMatch) score += 5
      if (hinted) score += 3
      candidates.push({ sId: s.id, gId: g.id, score })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  const links = {}
  const usedGroups = new Set()
  for (const c of candidates) {
    if (links[c.sId] !== undefined || usedGroups.has(c.gId)) continue
    links[c.sId] = c.gId
    usedGroups.add(c.gId)
  }

  // A group we created ourselves stays linked while it exists, even if its tabs were all swapped out.
  for (const s of sessions) {
    const hinted = hints[s.id]
    if (links[s.id] === undefined && hinted !== undefined &&
        !usedGroups.has(hinted) && liveGroups.some(g => g.id === hinted)) {
      links[s.id] = hinted
      usedGroups.add(hinted)
    }
  }
  return links
}