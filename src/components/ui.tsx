import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { STATUS_AR, STATUS_COLOR } from '../lib/types'

export function Section({ id, title, hint, children, action }: { id?: string; title: string; hint?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <motion.section
      id={id}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="scroll-mt-24"
    >
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white sm:text-2xl">{title}</h2>
          {hint && <p className="mt-1 text-sm text-white/50">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </motion.section>
  )
}

export function CountUp({ to, suffix = '', decimals = 0 }: { to: number; suffix?: string; decimals?: number }) {
  const reduce = useReducedMotion()
  const [v, setV] = useState(reduce ? to : 0)
  useEffect(() => {
    if (reduce) { setV(to); return }
    let raf = 0
    const t0 = performance.now()
    const dur = 1400
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      setV(to * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, reduce])
  return <span className="num">{v.toFixed(decimals)}{suffix}</span>
}

export function StatusPill({ status }: { status: string }) {
  const c = STATUS_COLOR[status] || '#94a3b8'
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium" style={{ background: c + '22', color: c, border: `1px solid ${c}44` }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {STATUS_AR[status] || status}
    </span>
  )
}

export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <motion.button
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${active ? 'border-cyan-300/60 bg-cyan-300/15 text-cyan-100' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'}`}
    >
      {children}
    </motion.button>
  )
}

export function Modal({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            className="glass relative max-h-[88dvh] w-full overflow-y-auto rounded-b-none p-5 sm:max-w-xl sm:rounded-b-[1.4rem]"
            style={{ background: 'linear-gradient(160deg,#14112a,#0b0a18)' }}
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold">{title}</h3>
              <button onClick={onClose} aria-label="إغلاق" className="rounded-full p-2 text-white/60 hover:bg-white/10"><X size={18} /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Toast({ text }: { text: string | null }) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          className="glass fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 px-4 py-3 text-sm shadow-2xl sm:bottom-8"
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 30, opacity: 0 }}
        >
          {text}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
