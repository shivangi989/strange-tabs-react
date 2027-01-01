import { useState, useEffect } from 'react'

const MODES = [
  { id: 'smart', label: 'Smart', tip: 'Keyword + meaning together' },
  { id: 'meaning', label: 'Meaning', tip: 'Find tabs by what they are about' },
  { id: 'keyword', label: 'Keyword', tip: 'Exact words in title, URL or summary' }
]

export default function StrangeSearch({ onSearch, onOpenTab, showModes = true }) {
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState('smart')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)

  useEffect(() => {
    if (!query.trim()) { setResults([]); setSearched(false) }
  }, [query])

  const run = async (m = mode) => {
    const q = query.trim()
    if (q.length < 2) return
    setLoading(true)
    setSearched(true)
    try {
      setResults(await onSearch(q, m))
    } catch (err) {
      console.error('[StrangeSearch]', err)
      setResults([])
    } finally {
      setLoading(false)
    }
  }

  const canSearch = query.trim().length >= 2 && !loading

  return (
    <div className="w-full space-y-2 mb-4">
      <div className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run()}
          placeholder={showModes ? 'Search your tabs...' : 'Search titles and addresses...'}
          className="flex-1 bg-slate-900/60 border border-orange-500/25 hover:border-orange-500/50 rounded-xl px-3 py-2.5 text-[11px] text-slate-200 placeholder-slate-500 focus:outline-none focus:border-orange-500/70 focus:shadow-[0_0_12px_rgba(249,115,22,0.25)] transition-all"
        />
        <button
          onClick={() => run()}
          disabled={!canSearch}
          title={canSearch ? 'Search' : 'Type at least 2 characters'}
          className="px-4 py-2.5 bg-linear-to-r from-orange-600 to-amber-600 rounded-xl text-white text-xs font-bold transition-all hover:brightness-110 hover:shadow-[0_0_14px_rgba(249,115,22,0.45)] active:scale-95 disabled:opacity-40 disabled:hover:brightness-100 disabled:hover:shadow-none"
        >
          {loading ? '⟳' : '✦'}
        </button>
      </div>

      {showModes && (
        <div className="flex gap-1">
          {MODES.map(m => (
            <button
              key={m.id}
              title={m.tip}
              onClick={() => { setMode(m.id); if (query.trim()) run(m.id) }}
              className={`px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider border transition-colors ${
                mode === m.id
                  ? 'bg-orange-500/20 border-orange-500/50 text-orange-300'
                  : 'border-slate-800 text-slate-500 hover:text-slate-200 hover:border-slate-600'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}

      {searched && (
        <div className="space-y-1.5">
          {!loading && results.length === 0 && (
            <p className="text-slate-500 text-[10px] text-center py-2">
              {showModes
                ? 'No matches. Try Keyword mode, or the tab may not be indexed yet.'
                : 'No matches. Try fewer or different words.'}
            </p>
          )}
          {results.map((r) => (
            <div
              key={r.id}
              onClick={() => onOpenTab(r.url)}
              title="Open or jump to this tab"
              className="p-2.5 bg-slate-900/40 border border-slate-800 rounded-lg hover:border-orange-500/40 hover:bg-slate-900/70 cursor-pointer transition-all"
            >
              <p className="text-[11px] text-slate-200 truncate">{r.title || r.url}</p>
              {r.summary && <p className="text-[9px] text-slate-500 line-clamp-2 leading-snug mt-0.5">{r.summary}</p>}
              <span className="text-[8px] text-orange-500/70 font-mono">
                {r.matchType === 'keyword' ? 'keyword match' : `${Math.round(r.similarity * 100)}% match`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}