import { motion } from 'motion/react'
import { useState } from 'react'
import { CheckCheck, ExternalLink, Inbox as InboxIcon, Send } from 'lucide-react'
import type { Activity, Email } from '../lib/types'
import { CATEGORY_AR, VERDICT_AR } from '../lib/types'
import { Modal } from './ui'

const CAT_COLOR: Record<string, string> = {
  Interview: '#34d399', Offer: '#fbbf24', Rejection: '#f87171', Question: '#22d3ee', Assessment: '#a78bfa', Confirmation: '#60a5fa', Viewed: '#38bdf8', Info: '#94a3b8',
}

export function who(e: Email) {
  const c = String(e.Company || '').trim()
  if (c && !c.startsWith('<')) return c
  const raw = String(e.From || c)
  const name = raw.replace(/<.*>/, '').replace(/"/g, '').trim()
  if (name) return name
  const dom = raw.match(/@([^>\s]+)/)
  return dom ? dom[1].replace(/^(mail|email|jobs|careers)\./, '') : raw
}

export const CAT_COLORS = CAT_COLOR

export function Inbox({ emails, onSend, onSkip }: { emails: Email[]; onSend: (e: Email, text: string) => Promise<void>; onSkip: (e: Email) => void }) {
  const [open, setOpen] = useState<Email | null>(null)
  const [text, setText] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const sorted = [...emails].sort((a, b) => String(b.Date).localeCompare(String(a.Date)))
  const groups = {
    pending: sorted.filter((e) => e.ReplyStatus === 'Pending'),
    replies: sorted.filter((e) => e.Category !== 'Confirmation'),
    good: sorted.filter((e) => /Interview|Offer|Assessment|Question/.test(e.Category)),
    rejected: sorted.filter((e) => e.Category === 'Rejection'),
    confirm: sorted.filter((e) => e.Category === 'Confirmation'),
    all: sorted,
  }
  const tabs: { id: keyof typeof groups; label: string }[] = [
    { id: 'pending', label: 'محتاج ردك' },
    { id: 'replies', label: 'ردود الشركات' },
    { id: 'good', label: 'مقابلات وأسئلة' },
    { id: 'rejected', label: 'رفض' },
    { id: 'confirm', label: 'تأكيد استلام' },
    { id: 'all', label: 'الكل' },
  ]
  const [tab, setTab] = useState<keyof typeof groups>(groups.pending.length ? 'pending' : groups.replies.length ? 'replies' : 'all')
  const [more, setMore] = useState(false)
  const list = more ? groups[tab] : groups[tab].slice(0, 6)

  if (!sorted.length) {
    return (
      <div className="glass flex flex-col items-center gap-3 p-10 text-center">
        <InboxIcon className="text-white/30" size={36} />
        <p className="text-white/60">لسه مفيش ردود. أول ما شركة ترد على إيميلك هتظهر هنا، وهيجيلك إشعار.</p>
      </div>
    )
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => { setTab(t.id); setMore(false) }}
            className={`rounded-full px-3.5 py-1.5 text-sm transition ${tab === t.id ? 'bg-white text-black' : 'bg-white/5 text-white/70 hover:bg-white/10'}`}>
            {t.label} <span className="num opacity-60">({groups[t.id].length})</span>
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {!list.length && <div className="glass p-6 text-center text-sm text-white/55">{tab === 'pending' ? 'مفيش إيميلات مستنية ردك دلوقتي.' : tab === 'replies' ? 'لسه مفيش ردود من شركات. أول ما حد يرد هيظهر هنا وهيجيلك إشعار.' : 'مفيش حاجة هنا.'}</div>}
        {list.map((e, i) => {
          const c = CAT_COLOR[e.Category] || '#94a3b8'
          const pending = e.ReplyStatus === 'Pending'
          return (
            <motion.button key={e.ID} onClick={() => { setOpen(e); setText(e.DraftText || ''); setConfirm(false) }}
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04 }}
              className={`glass block w-full p-4 text-start ${pending ? 'ring-1 ring-emerald-300/40' : ''}`}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ background: c + '22', color: c }}>{CATEGORY_AR[e.Category] || e.Category}</span>
                {pending && <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-xs text-emerald-200">مستني ردك</span>}
                {e.ReplyStatus === 'Sent' && <span className="inline-flex items-center gap-1 text-xs text-white/50"><CheckCheck size={14} />اترد عليه</span>}
                <span className="num ms-auto text-xs text-white/40">{String(e.Date).slice(0, 16).replace('T', ' ')}</span>
              </div>
              <div className="mb-1 text-sm font-semibold" style={{ color: c }}>{VERDICT_AR[e.Category] || ''}</div>
              <div className="truncate text-sm text-white/80" dir="auto">{who(e)}{e.Role ? ' • ' + e.Role : ''}</div>
              <div className="truncate text-sm text-white/55" dir="auto">{e.Subject}</div>
              <p className="mt-1 line-clamp-2 text-sm text-white/45" dir="auto">{e.Body || e.Snippet}</p>
            </motion.button>
          )
        })}
        {groups[tab].length > 6 && (
          <button onClick={() => setMore(!more)} className="w-full rounded-xl bg-white/5 py-2.5 text-sm text-white/70 hover:bg-white/10">
            {more ? 'عرض أقل' : `عرض الكل (${groups[tab].length})`}
          </button>
        )}
      </div>

      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open ? who(open) : 'إيميل'}>
        {open && (
          <div className="space-y-4">
            <div className="rounded-xl p-3 text-sm font-semibold" style={{ background: (CAT_COLOR[open.Category] || '#94a3b8') + '22', color: CAT_COLOR[open.Category] || '#cbd5e1' }}>
              {VERDICT_AR[open.Category] || open.Category}
              <div className="mt-1 text-xs font-normal text-white/70" dir="auto">{open.Role ? 'الوظيفة: ' + open.Role : (open.Category !== 'Confirmation' ? 'مقدرتش أحدد أنهي وظيفة عند الشركة دي بالظبط، افتح الإيميل للتأكد' : '')}</div>
            </div>
            <div className="rounded-xl bg-white/5 p-3">
              <div className="text-xs text-white/45" dir="auto">{open.From}</div>
              <div className="mt-1 font-semibold" dir="auto">{open.Subject}</div>
              <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-white/75" dir="auto">{open.Body || open.Snippet}</p>
            </div>
            {open.ReplyStatus === 'Pending' ? (
              <>
                <div>
                  <div className="mb-2 text-sm text-white/55">مسودة الرد (عدّلها براحتك قبل الإرسال)</div>
                  <textarea value={text} onChange={(ev) => setText(ev.target.value)} dir="auto" rows={9}
                    className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm leading-relaxed outline-none focus:border-cyan-300/50" />
                </div>
                {!confirm ? (
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setConfirm(true)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/85 px-4 py-2.5 text-sm font-semibold hover:bg-emerald-500"><Send size={15} />إرسال الرد</button>
                    <button onClick={() => { onSkip(open); setOpen(null) }} className="rounded-xl bg-white/10 px-4 py-2.5 text-sm hover:bg-white/15">مش محتاج رد</button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-300/30 bg-emerald-400/10 p-3">
                    <p className="mb-3 text-sm">هيتبعت الرد ده من إيميلك للمرسل. متأكد؟</p>
                    <div className="flex gap-2">
                      <button disabled={busy} onClick={async () => { setBusy(true); await onSend(open, text); setBusy(false); setOpen(null) }}
                        className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'بيتبعت...' : 'أيوه، ابعت'}</button>
                      <button onClick={() => setConfirm(false)} className="rounded-xl bg-white/10 px-4 py-2 text-sm">رجوع</button>
                    </div>
                  </div>
                )}
              </>
            ) : open.DraftText ? (
              <div className="rounded-xl bg-white/5 p-3 text-sm leading-relaxed whitespace-pre-wrap" dir="auto">{open.DraftText}</div>
            ) : null}
            {open.Link && <a href={open.Link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm text-cyan-200">افتح في جيميل <ExternalLink size={14} /></a>}
          </div>
        )}
      </Modal>
    </>
  )
}

export function Timeline({ items }: { items: Activity[] }) {
  const list = [...items].reverse().slice(0, 12)
  return (
    <div className="glass p-5">
      <ol className="relative space-y-4 border-s border-white/10 ps-5">
        {list.map((a, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: 20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }} className="relative">
            <span className="absolute -start-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-gradient-to-br from-violet-400 to-cyan-300" />
            <div className="text-sm" dir="auto">{a.Event}</div>
            <div className="num text-xs text-white/40">{String(a.Date).slice(0, 16).replace('T', ' ')}</div>
          </motion.li>
        ))}
        {!list.length && <li className="text-sm text-white/50">لسه مفيش نشاط.</li>}
      </ol>
    </div>
  )
}
