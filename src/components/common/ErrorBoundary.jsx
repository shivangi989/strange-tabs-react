import { Component } from 'react'

export default class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('[ErrorBoundary]', error, info) }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="w-[350px] h-[550px] bg-slate-950 text-white flex flex-col items-center justify-center text-center p-8 border border-orange-500/20">
        <p className="text-orange-400 font-bold tracking-wider mb-2">The portal flickered</p>
        <p className="text-[11px] text-slate-400 mb-5 leading-relaxed">
          Something went wrong. Your saved workspaces are safe.
        </p>
        <div className="flex gap-3">
          <button onClick={() => this.setState({ error: null })} className="px-3 py-1.5 rounded-lg border border-orange-500/40 text-orange-300 text-[11px] font-bold">
            Try again
          </button>
          <button onClick={() => window.location.reload()} className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 text-[11px]">
            Reload
          </button>
        </div>
      </div>
    )
  }
}