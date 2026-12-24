// public/background.js
// Service worker — stays alive when popup is closed
// Handles: tab group sync AND AI enrichment job queue

const SUPABASE_URL = 'https://eomuxbpfvisnkvzstblz.supabase.co'
const SUPABASE_ANON_KEY ='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVvbXV4YnBmdmlzbmt2enN0Ymx6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2OTEzNDQsImV4cCI6MjA5NDI2NzM0NH0.WmOXrxUld51OyF3SKVHESJV-pxPf8nCGlLLidXxpUmc'
const AI_URL = `https://eomuxbpfvisnkvzstblz.supabase.co/functions/v1/ai-process`

let isProcessing = false
let rerun = false

// ── Browser tab-group rename/recolor → stored until popup opens ──
chrome.tabGroups.onUpdated.addListener(async (group) => {
  const { pendingGroupUpdates = [] } = await chrome.storage.local.get('pendingGroupUpdates')
  const next = pendingGroupUpdates.filter(u => u.chromeGroupId !== group.id)
  next.push({ chromeGroupId: group.id, title: group.title, color: group.color, timestamp: Date.now() })
  await chrome.storage.local.set({ pendingGroupUpdates: next })
})

// ── AI job triggers ──
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'PROCESS_AI_JOBS') {
    processAIJobs(message.accessToken).finally(() => sendResponse({ ok: true }))
    return true
  }
})

chrome.runtime.onStartup.addListener(async () => {
  const { supabaseAccessToken } = await chrome.storage.local.get('supabaseAccessToken')
  if (supabaseAccessToken) processAIJobs(supabaseAccessToken)
})

const headers = (token) => ({
  'Authorization': `Bearer ${token}`,
  'apikey': SUPABASE_ANON_KEY,
  'Content-Type': 'application/json'
})

async function processAIJobs(token) {
  if (!token) return
  if (isProcessing) { rerun = true; return }   // a new job arrived mid-run
  isProcessing = true
  try {
    do {
      rerun = false
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/ai_jobs?status=in.(pending,processing)&select=*&order=created_at.asc`,
        { headers: headers(token) }
      )
      if (!res.ok) { console.error('[BG] could not fetch jobs', res.status); return }
      const jobs = await res.json()
      for (const job of jobs) await processOneJob(job, token)
    } while (rerun)
  } catch (err) {
    console.error('[BG] job loop failed', err)
  } finally {
    isProcessing = false
  }
}

async function callAI(body, token, attempt = 1) {
  const res = await fetch(AI_URL, {
    method: 'POST', headers: headers(token), body: JSON.stringify(body)
  })
  if ((res.status === 429 || res.status >= 500) && attempt < 4) {
    await new Promise(r => setTimeout(r, attempt * 8000))   // back off 8s, 16s, 24s
    return callAI(body, token, attempt + 1)
  }
  if (!res.ok) throw new Error(`AI call failed: ${res.status}`)
  return res.json()
}

async function processOneJob(job, token) {
  try {
    await setJobStatus(job.id, 'processing', token)

    for (const tab of job.tabs) {
      await chrome.storage.local.get('keepalive')   // extension API call resets the idle timer

      const [sum, emb] = await Promise.allSettled([
        callAI({ action: 'summarize', content: tab.content || '', title: tab.title, url: tab.url }, token),
        callAI({
          action: 'embed', taskType: 'RETRIEVAL_DOCUMENT',
          text: `${tab.title}\n${tab.url}\n${tab.content || ''}`.slice(0, 2000)
        }, token)
      ])

      const patch = { raw_content: tab.content || '' }
      if (sum.status === 'fulfilled' && sum.value.summary) patch.summary = sum.value.summary
      if (emb.status === 'fulfilled' && Array.isArray(emb.value.embedding)) patch.embedding = emb.value.embedding
      if (sum.status === 'rejected') console.error('[BG] summarize failed', tab.url, sum.reason)
      if (emb.status === 'rejected') console.error('[BG] embed failed', tab.url, emb.reason)

      await fetch(`${SUPABASE_URL}/rest/v1/tabs?id=eq.${tab.id}`, {
        method: 'PATCH',
        headers: { ...headers(token), 'Prefer': 'return=minimal' },
        body: JSON.stringify(patch)
      })

      await new Promise(r => setTimeout(r, 1500))   // pace requests
    }

    await setJobStatus(job.id, 'done', token)
  } catch (err) {
    console.error('[BG] job failed', job.id, err)
    await setJobStatus(job.id, 'failed', token)
  }
}

async function setJobStatus(id, status, token) {
  await fetch(`${SUPABASE_URL}/rest/v1/ai_jobs?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...headers(token), 'Prefer': 'return=minimal' },
    body: JSON.stringify({ status, updated_at: new Date().toISOString() })
  })
}