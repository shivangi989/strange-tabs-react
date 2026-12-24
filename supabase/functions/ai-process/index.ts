import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"

const BASE = 'https://generativelanguage.googleapis.com/v1beta'
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// thinkingBudget 0 stops the model from spending the token limit on "thinking",
// which is what cut summaries off after a few words.
const generate = (prompt: string, key: string, maxOutputTokens: number, temperature: number) =>
  fetch(`${BASE}/models/gemini-2.5-flash:generateContent?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens, temperature, thinkingConfig: { thinkingBudget: 0 } }
    })
  })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Unauthorized' }, 401)

  const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } }
  )
  const { data: { user }, error: authError } = await supabaseClient.auth.getUser()
  if (authError || !user) return json({ error: 'Invalid session' }, 401)

  // Still the shared key. Per-user keys come after everything works.
  const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY')!

  try {
    const { action, content, title, url, text, titles, taskType } = await req.json()

    if (action === 'summarize') {
      const hasContent = content && content.trim().length >= 50
      const prompt = hasContent
        ? `Write exactly 2 complete sentences describing what this page is about. Be specific and factual. Never apologize or say you cannot summarize; if the content is noisy, use whatever is useful and infer the rest from the title.
Title: ${title}
URL: ${url}
Content: ${content.slice(0, 3000)}`
        : `Write exactly 1 complete, confident sentence describing what this page most likely is, based only on its title and URL. Never apologize or hedge.
Title: ${title}
URL: ${url}`

      const res = await generate(prompt, GEMINI_KEY, 300, 0.3)
      if (!res.ok) return json({ summary: null, debug: await res.text() }, res.status)

      const data = await res.json()
      const summary = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
      return json({ summary: summary || null })
    }

    if (action === 'embed') {
      const res = await fetch(`${BASE}/models/gemini-embedding-001:embedContent?key=${GEMINI_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: { parts: [{ text: (text || '').slice(0, 2000) }] },
          outputDimensionality: 768,
          taskType: taskType || 'RETRIEVAL_DOCUMENT'
        })
      })
      if (!res.ok) return json({ embedding: null, debug: await res.text() }, res.status)

      const data = await res.json()
      return json({ embedding: data.embedding?.values ?? null })
    }

    if (action === 'name_workspace') {
      const prompt = `Given these browser tab titles, write a 2-4 word workspace name for the common theme. Reply with ONLY the name.
Titles: ${(titles || []).join(', ')}`
      const res = await generate(prompt, GEMINI_KEY, 40, 0.4)
      if (!res.ok) return json({ name: null }, res.status)
      const data = await res.json()
      return json({ name: data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})