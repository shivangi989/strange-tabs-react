import { processTabsBatched, generateEmbedding } from './aiService.js'
import { supabase } from '../lib/supabase'

// ── Sessions ──
export async function createSession(userId, session) {
  const { data: sessionData, error: sessionError } = await supabase
    .from('sessions').insert({ user_id: userId, title: session.title }).select().single()
  if (sessionError) throw sessionError

  const { data: tabsData, error: tabsError } = await supabase
    .from('tabs')
    .insert(session.tabs.map(t => ({ session_id: sessionData.id, url: t.url, title: t.title })))
    .select()
  if (tabsError) throw tabsError

  return { ...sessionData, tabs: tabsData }
}

export async function fetchSessions(userId) {
  const { data, error } = await supabase
    .from('sessions')
    .select('id, title, created_at, color, chrome_group_id, tabs (id, url, title)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .order('created_at', { referencedTable: 'tabs', ascending: true })
  if (error) throw error
  return data
}

export async function renameSession(sessionId, title) {
  const { error } = await supabase.from('sessions').update({ title }).eq('id', sessionId)
  if (error) throw error
}

export async function deleteSession(sessionId) {
  const { error } = await supabase.from('sessions').delete().eq('id', sessionId)
  if (error) throw error
}

export async function updateSessionColor(sessionId, color) {
  const { error } = await supabase.from('sessions').update({ color }).eq('id', sessionId)
  if (error) throw error
}

export async function updateSessionFromBrowser(sessionId, { title, color }) {
  const { error } = await supabase.from('sessions').update({ title, color }).eq('id', sessionId)
  if (error) throw error
}

export async function updateSessionGroupId(sessionId, chromeGroupId) {
  const { error } = await supabase.from('sessions').update({ chrome_group_id: chromeGroupId }).eq('id', sessionId)
  if (error) throw error
}

// ── Tabs (these never touch other tabs' AI data) ──
export async function appendTabToSession(sessionId, title, url) {
  const { data, error } = await supabase
    .from('tabs').insert([{ session_id: sessionId, url, title }]).select()
  if (error) throw error
  return data?.[0]
}

export async function removeTabById(tabId) {
  const { error } = await supabase.from('tabs').delete().eq('id', tabId)
  if (error) throw error
}

export async function syncGroupDiff(sessionId, added, removed) {
  if (removed.length) {
    const { error } = await supabase.from('tabs').delete()
      .eq('session_id', sessionId).in('url', removed.map(t => t.url))
    if (error) throw error
  }
  if (!added.length) return []
  const { data, error } = await supabase.from('tabs')
    .insert(added.map(t => ({ session_id: sessionId, url: t.url, title: t.title })))
    .select()
  if (error) throw error
  return data
}

// ── AI ──
// Popup-side fallback, used only if queueing fails.
export async function enrichTabsWithAI(tabs) {
  const enriched = await processTabsBatched(tabs)
  await Promise.allSettled(enriched.map(async (t) => {
    const patch = { raw_content: t.raw_content || '' }
    if (t.summary) patch.summary = t.summary
    if (t.embedding) patch.embedding = t.embedding
    const { error } = await supabase.from('tabs').update(patch).eq('id', t.id)
    if (error) console.error('[enrich] update failed', t.id, error)
  }))
}

export async function queueAIJob(userId, sessionId, tabs) {
  const { error } = await supabase
    .from('ai_jobs').insert({ user_id: userId, session_id: sessionId, tabs, status: 'pending' })
  if (error) throw error
}

export async function fetchTabsNeedingIndex(userId, limit = 500) {
  const { data, error } = await supabase
    .from('tabs')
    .select('id, title, url, sessions!inner(user_id)')
    .is('embedding', null)
    .like('url', 'http%')
    .eq('sessions.user_id', userId)
    .limit(limit)
  if (error) throw error
  return (data ?? []).map(t => ({ id: t.id, title: t.title, url: t.url, content: '' }))
}

export async function getIndexStats(userId) {
  const base = () => supabase
    .from('tabs')
    .select('id, sessions!inner(user_id)', { count: 'exact', head: true })
    .like('url', 'http%')
    .eq('sessions.user_id', userId)
  const [all, missing] = await Promise.all([base(), base().is('embedding', null)])
  return { total: all.count ?? 0, missing: missing.count ?? 0 }
}

export async function cleanOldJobs() {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  await supabase.from('ai_jobs').delete().in('status', ['done', 'failed']).lt('created_at', cutoff)
}

// ── Search: smart = keyword + meaning, merged ──
export async function searchTabs(query, userId, mode = 'smart') {
  const q = query.trim()

  const keyword = async () => {
    const { data, error } = await supabase.rpc('search_tabs_keyword',
      { search_text: q, match_user_id: userId, match_count: 8 })
    if (error) { console.error('[search] keyword', error); return [] }
    return (data ?? []).map(r => ({ ...r, matchType: 'keyword' }))
  }

  const semantic = async () => {
    const embedding = await generateEmbedding(q, 'RETRIEVAL_QUERY')
    if (!embedding) return []
    const { data, error } = await supabase.rpc('search_tabs', {
      query_embedding: embedding, match_user_id: userId,
      match_threshold: 0.4, match_count: 8
    })
    if (error) { console.error('[search] semantic', error); return [] }
    return (data ?? []).map(r => ({ ...r, matchType: 'meaning' }))
  }

  if (mode === 'keyword') return keyword()
  if (mode === 'meaning') return semantic()

  const [kw, sem] = await Promise.all([keyword(), semantic().catch(() => [])])
  const seen = new Set(kw.map(r => r.id))
  return [...kw, ...sem.filter(r => !seen.has(r.id))].slice(0, 8)
}