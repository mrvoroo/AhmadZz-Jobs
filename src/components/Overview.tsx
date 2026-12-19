import { motion } from 'motion/react'
import { Briefcase, CalendarCheck, MailOpen, Sparkles, TrendingUp } from 'lucide-react'
import type { Application, Email } from '../lib/types'
import { STATUS_AR, STATUS_COLOR } from '../lib/types'
import { CountUp } from './ui'

export function Hero({ apps, emails }: { apps: Application[]; emails: Email[] }) {
  const sent = apps.filter((a) => a.Status !== 'Draft').length
  const responded = apps.filter((a) => ['Replied', 'Interview', 'Offer', 'Rejected'].includes(a.Status)).length
  const interviews = apps.filter((a) => a.Status === 'Interview' || a.Status === 'Offer').length
  const rate = sent ? (responded / sent) * 100 : 0
  const pending = emails.filter((e) => e.ReplyStatus === 'Pending').length
  const confirmed = new Set(emails.filter((e) => e.Category === 'Confirmation' && e.AppID !== '').map((e) => String(e.AppID))).size
  const drafts = apps.filter((a) => a.Status === 'Draft').length
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'صباح الخير' : hour < 18 ? 'نهارك سعيد' : 'مساء الخير'

  const stats = [
    { icon: Briefcase, label: 'تقديمات اتبعتت', value: sent, color: '#8b5cf6' },
    { icon: MailOpen, label: 'شركات ردّت', value: responded, color: '#22d3ee' },
    { icon: CalendarCheck, label: 'مقابلات', value: interviews, color: '#34d399' },
    { icon: TrendingUp, label: 'نسبة الردود', value: rate, color: '#fbbf24', suffix: '%', decimals: 0 },
  ]

  return (
    <div className="pt-4">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="mb-6">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70">
          <Sparkles size={14} className="text-cyan-300" />
          متصل بالشيت وبيتابع إيميلك كل 10 دقايق
        </div>
        <h1 className="text-3xl font-bold leading-tight sm:text-5xl">
          {greet} يا أحمد،
          <br />
          <span className="text-gradient">كل تقديم خطوة لقدّام.</span>
        </h1>
        <p className="mt-3 text-sm text-white/55">
          <span className="num">{sent}</span> تقديم اتبعت، الشركات أكّدت استلام <span className="num">{confirmed}</span> منهم
          {drafts > 0 && <>، و<span className="num">{drafts}</span> لسه مسودة</>}.
        </p>
        {pending > 0 && (
          <motion.a href="#inbox" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.5 }}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-400/15 px-4 py-2 text-sm text-emerald-200 ring-1 ring-emerald-300/30">
            <span className="pulse-dot h-2 w-2 rounded-full bg-emerald-300 text-emerald-300" />
            فيه {pending} إيميل مستني ردك
          </motion.a>
        )}
      </motion.div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div key={s.label} className="glass glow-border p-4 sm:p-5"
            initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.15 + i * 0.08, type: 'spring', stiffness: 200, damping: 22 }}
            whileHover={{ y: -4 }}>
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: s.color + '22', color: s.color }}>
              <s.icon size={18} />
            </div>
            <div className="text-3xl font-bold sm:text-4xl"><CountUp to={s.value} suffix={s.suffix} decimals={s.decimals} /></div>
            <div className="mt-1 text-sm text-white/55">{s.label}</div>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

const STAGES = ['Applied', 'Replied', 'Interview', 'Offer', 'Rejected']

export function Pipeline({ apps }: { apps: Application[] }) {
  const total = Math.max(1, apps.filter((a) => a.Status !== 'Draft').length)
  return (
    <div className="glass p-5">
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-white/5">
        {STAGES.map((s, i) => {
          const n = apps.filter((a) => a.Status === s).length
          return (
            <motion.div key={s} title={`${STATUS_AR[s]}: ${n}`} style={{ background: STATUS_COLOR[s] }}
              initial={{ width: 0 }} whileInView={{ width: `${(n / total) * 100}%` }} viewport={{ once: true }}
              transition={{ duration: 1, delay: i * 0.12, ease: [0.22, 1, 0.36, 1] }} />
          )
        })}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
        {STAGES.map((s) => (
          <div key={s} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS_COLOR[s] }} />
            <span className="text-sm text-white/70">{STATUS_AR[s]}</span>
            <span className="num ms-auto text-sm font-bold sm:ms-1">{apps.filter((a) => a.Status === s).length}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
