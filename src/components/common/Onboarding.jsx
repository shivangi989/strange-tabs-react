const STEPS = [
  ['✦', 'Conjure Workspace', 'Pick open tabs and save them as a workspace. They also become a colored tab group in your browser.'],
  ['⋮', 'The menu on each card', 'Rename, recolor, add the current tab, reopen, or delete a workspace.'],
  ['●', 'Status chip', 'Open: the group is open here. Saved only: stored but closed. Out of sync: the open group has changed since you saved it.'],
  ['⌁', 'Sever vs Collapse', 'Sever Group ungroups the tabs but keeps them open. Collapse Cores closes them. Neither deletes the saved copy.'],
  ['⌕', 'Search', 'Type words from a title or web address to find any saved tab.']
]

export default function Onboarding({ onDone }) {
  return (
    <div className="mb-4 p-3 rounded-xl border border-orange-500/30 bg-orange-500/5">
      <p className="text-[10px] font-bold tracking-[0.2em] text-orange-400 mb-2">HOW IT WORKS</p>
      <ul className="space-y-2">
        {STEPS.map(([icon, title, text]) => (
          <li key={title} className="flex gap-2 text-[10px] leading-snug">
            <span className="w-4 text-center text-orange-400 shrink-0">{icon}</span>
            <span className="text-slate-300"><b className="text-slate-100">{title}.</b> {text}</span>
          </li>
        ))}
      </ul>
      <button onClick={onDone} className="mt-3 text-[10px] font-bold text-orange-300 hover:underline">Got it</button>
    </div>
  )
}