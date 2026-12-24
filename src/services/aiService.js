import { supabase } from '../lib/supabase'

const callEdge = async (body) => {
  const { data, error } = await supabase.functions.invoke('ai-process', { body })
  if (error) throw error
  return data
}

export const summarizeContent = async (content, title, url) => {
  try {
    const data = await callEdge({ action: 'summarize', content, title, url })
    return data?.summary || null
  } catch (err) {
    console.error('[ai] summarize failed', err)
    return null
  }
}

export const generateEmbedding = async (text, taskType = 'RETRIEVAL_DOCUMENT') => {
  if (!text?.trim()) return null
  try {
    const data = await callEdge({ action: 'embed', text, taskType })
    return Array.isArray(data?.embedding) ? data.embedding : null
  } catch (err) {
    console.error('[ai] embed failed', err)
    return null
  }
}

export const processTab = async ({ content = '', title, url }) => {
  if (!title || !/^https?:\/\//.test(url || '')) {
    return { summary: null, embedding: null, raw_content: content }
  }
  const [summary, embedding] = await Promise.all([
    summarizeContent(content, title, url),
    generateEmbedding(`${title}\n${url}\n${content}`.slice(0, 2000))
  ])
  return { summary, embedding, raw_content: content }
}

// Popup-side fallback only. The normal path is the background worker.
export const processTabsBatched = async (tabs, batchSize = 2, delayMs = 3000) => {
  const out = []
  for (let i = 0; i < tabs.length; i += batchSize) {
    const batch = tabs.slice(i, i + batchSize)
    const done = await Promise.all(batch.map(async (tab) => ({ ...tab, ...(await processTab(tab)) })))
    out.push(...done)
    if (i + batchSize < tabs.length) await new Promise(r => setTimeout(r, delayMs))
  }
  return out
}