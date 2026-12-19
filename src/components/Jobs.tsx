import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { ExternalLink, MapPin, Search } from 'lucide-react'
import type { Application } from '../lib/types'
import { STATUS_AR, TRACK_AR } from '../lib/types'
import { Chip, Modal, StatusPill } from './ui'

export function Jobs({ apps, onOpen }: { apps: Application[]; onOpen: (a: Application) => void }) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [track, setTrack] = useState('all')
  const statuses = useMemo(() => [...new Set(apps.map((a) => a.Status))], [apps])
  const tracks = useMemo(() => [...new Set(apps.map((a) => a.Track))], [apps])
  const list = apps
    .filter((a) => status === 'all' || a.Status === status)
    .filter((a) => track === 'all' || a.Track === track)
    .filter((a) => !q || `${a.Company} ${a.Role} ${a.Location}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => String(b.Date).localeCompare(String(a.Date)) || Number(b.ID) - Number(a.ID))

  return (
    <div>
      <label className="glass mb-3 flex items-center gap-2 px-4 py-3">
        <Search size={18} className="text-white/40" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر بالشركة أو الوظيفة أو المدينة"
          className="w-full bg-transparent text-sm outline-none placeholder:text-white/35" />
      </label>
      <div className="scroll-x -mx-1 mb-2 flex gap-2 px-1 pb-1">
        <Chip active={status === 'all'} onClick={() => setStatus('all')}>الكل ({apps.length})</Chip>
        {statuses.map((s) => <Chip key={s} active={status === s} onClick={() => setStatus(s)}>{STATUS_AR[s] || s} ({apps.filter((a) => a.Status === s).length})</Chip>)}
      </div>
      <div className="scroll-x -mx-1 mb-4 flex gap-2 px-1 pb-1">
        <Chip active={track === 'all'} onClick={() => setTrack('all')}>كل المسارات</Chip>
        {tracks.map((t) => <Chip key={t} active={track === t} onClick={() => setTrack(t)}>{TRACK_AR[t] || t}</Chip>)}
      </div>

      <motion.div layout className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <AnimatePresence mode="popLayout">
          {list.map((a, i) => (
            <motion.button layout key={a.ID} onClick={() => onOpen(a)}
              initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              transition={{ delay: Math.min(i, 10) * 0.035, type: 'spring', stiffness: 260, damping: 26 }}
              whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }}
              className="glass group p-4 text-start">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/30 to-cyan-400/20 text-base font-bold">
                  {String(a.Company).trim().charAt(0).toUpperCase()}
                </div>
                <StatusPill status={a.Status} />
              </div>
              <div className="line-clamp-2 font-semibold leading-snug text-white" dir="auto">{a.Role}</div>
              <div className="mt-1 text-sm text-white/60" dir="auto">{a.Company}</div>
              <div className="mt-3 flex items-center justify-between text-xs text-white/45">
                <span className="inline-flex items-center gap-1"><MapPin size={13} />{a.Location}</span>
                <span className="num">{String(a.Date).slice(0, 10)}</span>
              </div>
            </motion.button>
          ))}
        </AnimatePresence>
      </motion.div>
      {list.length === 0 && <p className="py-10 text-center text-white/50">مفيش نتايج بالفلتر ده.</p>}
    </div>
  )
}

const STATUS_OPTIONS = ['Applied', 'Replied', 'Interview', 'Offer', 'Rejected', 'Draft']

export function JobSheet({ app, onClose, onStatus }: { app: Application | null; onClose: () => void; onStatus: (a: Application, s: string) => void }) {
  return (
    <Modal open={Boolean(app)} onClose={onClose} title={app?.Company}>
      {app && (
        <div className="space-y-4">
          <div>
            <div className="text-lg font-semibold">{app.Role}</div>
            <div className="mt-1 text-sm text-white/55">{app.Location} · {TRACK_AR[app.Track] || app.Track} · تقدّمت يوم <span className="num">{String(app.Date).slice(0, 10)}</span></div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <Info label="السيرة المستخدمة" value={app.CV} />
            <Info label="طريقة التقديم" value={app.Source} />
            <Info label="درجة التوافق" value={`${app.Fit} / 10`} />
            <Info label="آخر تحديث" value={String(app.LastUpdate).slice(0, 10)} />
          </div>
          <Block label="ليه قدّمنا" text={app.Why} />
          {app.Notes && <Block label="ملاحظات" text={app.Notes} />}
          <div>
            <div className="mb-2 text-sm text-white/55">غيّر الحالة</div>
            <div className="flex flex-wrap gap-2">
              {STATUS_OPTIONS.map((s) => <Chip key={s} active={app.Status === s} onClick={() => onStatus(app, s)}>{STATUS_AR[s]}</Chip>)}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {app.JobURL && <a href={app.JobURL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-violet-500/80 px-4 py-2.5 text-sm font-medium hover:bg-violet-500">إعلان الوظيفة <ExternalLink size={15} /></a>}
            {app.CompanySite && <a href={app.CompanySite} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm hover:bg-white/15">موقع الشركة <ExternalLink size={15} /></a>}
          </div>
        </div>
      )}
    </Modal>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/5 p-3">
      <div className="text-xs text-white/45">{label}</div>
      <div className="mt-1 font-medium" dir="auto">{value || '—'}</div>
    </div>
  )
}

function Block({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-xl bg-white/5 p-3">
      <div className="mb-1 text-xs text-white/45">{label}</div>
      <p className="text-sm leading-relaxed" dir="auto">{text}</p>
    </div>
  )
}
