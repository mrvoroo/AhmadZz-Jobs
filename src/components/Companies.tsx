import { useMemo, useState } from 'react'
import { Building2, ExternalLink, Search } from 'lucide-react'
import type { Application, Email } from '../lib/types'
import { VERDICT_AR } from '../lib/types'
import { CAT_COLORS } from './Inbox'
import { StatusPill } from './ui'

const key = (s: string) => String(s || '').toLowerCase().replace(/confidentiel/g, 'confidential').replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim()

/* One card per company: every job applied to there, a short note on each, and the latest real email about it. */
export function Companies({ apps, emails, onOpen }: { apps: Application[]; emails: Email[]; onOpen: (a: Application) => void }) {
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; apps: Application[]; loose: Email[] }>()
    apps.forEach((a) => {
      const k = key(a.Company)
      if (!m.has(k)) m.set(k, { name: a.Company, apps: [], loose: [] })
      m.get(k)!.apps.push(a)
    })
    // Emails tied to a company but not to one specific job (company has several jobs and the mail did not say which).
    emails.forEach((e) => {
      if (e.AppID || e.Category === 'Confirmation') return
      const g = m.get(key(e.Company))
      if (g) g.loose.push(e)
    })
    return [...m.values()].sort((x, y) => {
      const last = (g: typeof x) => g.apps.map((a) => String(a.LastUpdate || a.Date)).sort().pop() || ''
      return last(y).localeCompare(last(x))
    })
  }, [apps, emails])

  const lastMail = (a: Application) => emails
    .filter((e) => String(e.AppID) === String(a.ID))
    .sort((x, y) => String(y.Date).localeCompare(String(x.Date)))[0]

  const list = groups.filter((g) => !q || `${g.name} ${g.apps.map((a) => a.Role).join(' ')}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <div>
      <label className="glass mb-4 flex items-center gap-2 px-4 py-3">
        <Search size={18} className="text-white/40" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر باسم الشركة أو الوظيفة"
          className="w-full bg-transparent text-sm outline-none placeholder:text-white/35" />
      </label>
      <p className="mb-3 text-sm text-white/50"><span className="num">{groups.length}</span> شركة</p>
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((g) => (
          <section key={g.name} className="glass p-4">
            <header className="mb-3 flex items-center gap-2">
              <Building2 size={18} className="text-cyan-200" />
              <h3 className="font-semibold" dir="auto">{g.name}</h3>
              <span className="num ms-auto rounded-full bg-white/10 px-2 py-0.5 text-xs">{g.apps.length} وظيفة</span>
            </header>
            <ul className="space-y-3">
              {g.apps.map((a) => {
                const m = lastMail(a)
                return (
                  <li key={a.ID} className="rounded-xl bg-white/5 p-3">
                    <button onClick={() => onOpen(a)} className="w-full text-start">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium" dir="auto">{a.Role}</span>
                        <span className="ms-auto"><StatusPill status={a.Status} /></span>
                      </div>
                      <div className="num mt-1 text-xs text-white/45">{String(a.Date).slice(0, 10)} • {a.Location || a.Country} • {a.Source}</div>
                      {a.Why && <p className="mt-1.5 text-sm text-white/65" dir="auto">{a.Why}</p>}
                    </button>
                    {m && (
                      <div className="mt-2 rounded-lg p-2 text-xs" style={{ background: (CAT_COLORS[m.Category] || '#94a3b8') + '1f' }}>
                        <span style={{ color: CAT_COLORS[m.Category] }}>{VERDICT_AR[m.Category] || m.Category}</span>
                        <span className="num text-white/40"> • {String(m.Date).slice(0, 10)}</span>
                        <p className="mt-1 line-clamp-2 text-white/60" dir="auto">{m.Body || m.Snippet}</p>
                        {m.Link && <a href={m.Link} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-cyan-200">الإيميل <ExternalLink size={12} /></a>}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {g.loose.length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-300/30 bg-amber-400/10 p-3 text-xs text-amber-100">
                <div className="mb-1 font-semibold">إيميلات من الشركة دي مش محدد فيها الوظيفة:</div>
                {g.loose.map((e) => (
                  <div key={e.ID} className="mt-1" dir="auto">
                    {VERDICT_AR[e.Category] || e.Category} • <span className="num">{String(e.Date).slice(0, 10)}</span> • {e.Subject}
                    {e.Link && <a href={e.Link} target="_blank" rel="noreferrer" className="ms-1 text-cyan-200">افتح</a>}
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
