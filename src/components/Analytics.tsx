import { motion } from 'motion/react'
import { Area, AreaChart, Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Trophy } from 'lucide-react'
import type { Application } from '../lib/types'
import { TRACK_AR } from '../lib/types'
import { StatusPill } from './ui'

const PALETTE = ['#8b5cf6', '#22d3ee', '#34d399', '#fbbf24', '#f472b6', '#60a5fa']
const tip = { background: '#14112a', border: '1px solid rgba(255,255,255,.1)', borderRadius: 12, color: '#fff', fontFamily: 'IBM Plex Sans Arabic' }

function countBy(apps: Application[], key: (a: Application) => string) {
  const m = new Map<string, number>()
  apps.forEach((a) => m.set(key(a), (m.get(key(a)) || 0) + 1))
  return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
}

export function Charts({ apps }: { apps: Application[] }) {
  const sent = apps.filter((a) => a.Status !== 'Draft')
  const days = new Map<string, number>()
  for (let i = 13; i >= 0; i--) days.set(new Date(Date.now() - i * 86400000).toISOString().slice(5, 10), 0)
  sent.forEach((a) => {
    const k = String(a.Date).slice(5, 10)
    if (days.has(k)) days.set(k, (days.get(k) || 0) + 1)
  })
  const byDay = [...days.entries()].map(([d, n]) => ({ d, n }))
  let cum = 0
  const cumulative = byDay.map((x) => ({ d: x.d, n: (cum += x.n) }))
  const byTrack = countBy(sent, (a) => TRACK_AR[a.Track] || a.Track)
  const byCity = countBy(sent, (a) => String(a.Location).replace(/\s*\(.*\)/, ''))
  const bySource = countBy(sent, (a) => (/linkedin/i.test(a.Source) ? 'لينكدإن' : /workable/i.test(a.Source) ? 'مواقع الشركات' : a.Source))

  const card = 'glass p-4 sm:p-5'
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={card + ' lg:col-span-2'}>
        <div className="mb-2 text-sm text-white/60">التقديمات خلال آخر أسبوعين (تراكمي)</div>
        <div className="h-56" dir="ltr">
          <ResponsiveContainer>
            <AreaChart data={cumulative} margin={{ left: -20, right: 8, top: 8 }}>
              <defs>
                <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#8b5cf6" stopOpacity={0.7} />
                  <stop offset="1" stopColor="#22d3ee" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="d" tick={{ fill: '#ffffff80', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fill: '#ffffff80', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tip} formatter={(v) => [v, 'تقديم']} />
              <Area type="monotone" dataKey="n" stroke="#a78bfa" strokeWidth={2.5} fill="url(#ga)" animationDuration={1600} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className={card}>
        <div className="mb-2 text-sm text-white/60">حسب المسار</div>
        <div className="flex items-center gap-4">
          <div className="h-44 w-44 shrink-0">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={byTrack} dataKey="value" innerRadius={46} outerRadius={78} paddingAngle={3} stroke="none" animationDuration={1400}>
                  {byTrack.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                </Pie>
                <Tooltip contentStyle={tip} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-2 text-sm">
            {byTrack.map((t, i) => (
              <li key={t.name} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                <span className="text-white/75">{t.name}</span>
                <span className="num font-bold">{t.value}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className={card}>
        <div className="mb-2 text-sm text-white/60">حسب المدينة</div>
        <div className="h-44" dir="ltr">
          <ResponsiveContainer>
            <BarChart data={byCity} layout="vertical" margin={{ left: 10, right: 16 }}>
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis type="category" dataKey="name" width={110} tick={{ fill: '#ffffffb0', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tip} cursor={{ fill: 'rgba(255,255,255,.04)' }} />
              <Bar dataKey="value" radius={[0, 8, 8, 0]} animationDuration={1400}>
                {byCity.map((_, i) => <Cell key={i} fill={PALETTE[(i + 1) % PALETTE.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className={card + ' lg:col-span-2'}>
        <div className="mb-3 text-sm text-white/60">مصادر التقديم</div>
        <div className="space-y-3">
          {bySource.map((s, i) => (
            <div key={s.name}>
              <div className="mb-1 flex justify-between text-sm"><span>{s.name}</span><span className="num">{s.value}</span></div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/5">
                <motion.div className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${PALETTE[i % 6]}, ${PALETTE[(i + 1) % 6]})` }}
                  initial={{ width: 0 }} whileInView={{ width: `${(s.value / Math.max(1, sent.length)) * 100}%` }} viewport={{ once: true }}
                  transition={{ duration: 1.1, delay: i * 0.1 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function Ranking({ apps, onOpen }: { apps: Application[]; onOpen: (a: Application) => void }) {
  const top = [...apps].sort((a, b) => Number(b.Fit) - Number(a.Fit)).slice(0, 7)
  return (
    <div className="glass divide-y divide-white/5">
      {top.map((a, i) => (
        <motion.button key={a.ID} onClick={() => onOpen(a)}
          className="flex w-full items-center gap-3 p-4 text-start transition-colors hover:bg-white/5"
          initial={{ opacity: 0, x: 30 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06 }}>
          <div className={`num flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${i === 0 ? 'bg-amber-300/20 text-amber-200' : 'bg-white/5 text-white/70'}`}>
            {i === 0 ? <Trophy size={16} /> : i + 1}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold" dir="auto">{a.Role}</div>
            <div className="truncate text-sm text-white/50" dir="auto">{a.Company} · {a.Location}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/5">
              <motion.div className="h-full rounded-full bg-gradient-to-l from-violet-500 to-cyan-400"
                initial={{ width: 0 }} whileInView={{ width: `${Number(a.Fit) * 10}%` }} viewport={{ once: true }} transition={{ duration: 1, delay: 0.2 + i * 0.06 }} />
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="num text-lg font-bold text-cyan-200">{a.Fit}<span className="text-xs text-white/40">/10</span></span>
            <StatusPill status={a.Status} />
          </div>
        </motion.button>
      ))}
    </div>
  )
}
