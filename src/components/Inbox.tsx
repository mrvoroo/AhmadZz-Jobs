import { motion } from 'motion/react'
import { useState } from 'react'
import { CheckCheck, ExternalLink, Inbox as InboxIcon, Send } from 'lucide-react'
import type { Activity, Email } from '../lib/types'
import { CATEGORY_AR } from '../lib/types'
import { Modal } from './ui'

const CAT_COLOR: Record<string, string> = {
  Interview: '#34d399', Offer: '#fbbf24', Rejection: '#f87171', Question: '#22d3ee', Assessment: '#a78bfa', Confirmation: '#60a5fa', Info: '#94a3b8',
}

export function Inbox({ emails, onSend, onSkip }: { emails: Email[]; onSend: (e: Email, text: string) => Promise<void>; onSkip: (e: Email) => void }) {
  const [open, setOpen] = useState<Email | null>(null)
  const [text, setText] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const list = [...emails].sort((a, b) => String(b.Date).localeCompare(String(a.Date)))

  if (!list.length) {
    return (
      <div className="glass flex flex-col items-center gap-3 p-10 text-center">
        <InboxIcon className="text-white/30" size={36} />
        <p className="text-white/60">لسه مفيش ردود. أول ما شركة ترد على إيميلك هتظهر هنا، وهيجيلك إشعار.</p>
      </div>
    )
  }

  return (
    <>
      <div className="space-y-3">
        {list.map((e, i) => {
          const c = CAT_COLOR[e.Category] || '#94a3b8'
          const pending = e.ReplyStatus === 'Pending'
          return (
            <motion.button key={e.ID} onClick={() => { setOpen(e); setText(e.DraftText || ''); setConfirm(false) }}
              initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }}
              className={`glass block w-full p-4 text-start ${pending ? 'ring-1 ring-emerald-300/40' : ''}`}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ background: c + '22', color: c }}>{CATEGORY_AR[e.Category] || e.Category}</span>
                {pending && <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-xs text-emerald-200">مستني ردك</span>}
                {e.ReplyStatus === 'Sent' && <span className="inline-flex items-center gap-1 text-xs text-white/50"><CheckCheck size={14} />اترد عليه</span>}
                <span className="num ms-auto text-xs text-white/40">{String(e.Date).slice(0, 16).replace('T', ' ')}</span>
              </div>
              <div className="truncate font-semibold" dir="auto">{e.Subject}</div>
              <div className="truncate text-sm text-white/55" dir="auto">{e.Company || e.From}</div>
              <p className="mt-1 line-clamp-2 text-sm text-white/45" dir="auto">{e.Snippet}</p>
            </motion.button>
          )
        })}
      </div>

      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open?.Company || 'إيميل'}>
        {open && (
          <div className="space-y-4">
            <div className="rounded-xl bg-white/5 p-3">
              <div className="text-xs text-white/45" dir="auto">{open.From}</div>
              <div className="mt-1 font-semibold" dir="auto">{open.Subject}</div>
              <p className="mt-2 text-sm leading-relaxed text-white/70" dir="auto">{open.Snippet}</p>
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
