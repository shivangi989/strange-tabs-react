export default function SessionSkeleton() {
  return (
    <div className="space-y-3 pb-4">
      {[0, 1, 2].map(i => (
        <div key={i} className="h-[62px] rounded-xl bg-slate-900/40 border border-slate-900 animate-pulse" />
      ))}
    </div>
  )
}