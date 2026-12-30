export const SESSION_COLORS = {
  orange:  { border: 'border-l-orange-500',  dot: 'bg-orange-500',  chrome: 'orange' },
  purple:  { border: 'border-l-purple-500',  dot: 'bg-purple-500',  chrome: 'purple' },
  emerald: { border: 'border-l-emerald-500', dot: 'bg-emerald-500', chrome: 'green'  },
  blue:    { border: 'border-l-blue-500',    dot: 'bg-blue-500',    chrome: 'blue'   },
  rose:    { border: 'border-l-rose-500',    dot: 'bg-rose-500',    chrome: 'red'    },
  yellow:  { border: 'border-l-yellow-500',  dot: 'bg-yellow-500',  chrome: 'yellow' },
  pink:    { border: 'border-l-pink-500',    dot: 'bg-pink-500',    chrome: 'pink'   },
  cyan:    { border: 'border-l-cyan-500',    dot: 'bg-cyan-500',    chrome: 'cyan'   },
  grey:    { border: 'border-l-slate-400',   dot: 'bg-slate-400',   chrome: 'grey'   }
}

export const chromeColorOf = (name) => SESSION_COLORS[name]?.chrome || 'orange'

export const sessionColorFromChrome = (chromeColor) =>
  Object.keys(SESSION_COLORS).find(k => SESSION_COLORS[k].chrome === chromeColor) || null

export const dotOfChromeColor = (chromeColor) =>
  SESSION_COLORS[sessionColorFromChrome(chromeColor)]?.dot || 'bg-slate-500'