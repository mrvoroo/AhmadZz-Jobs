import { motion } from 'motion/react'
import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { saveConfig, getConfig } from '../lib/api'

export function Lock({ onUnlock, wrong }: { onUnlock: () => void; wrong: boolean }) {
  const [key, setKey] = useState('')
  return (
    <div className="flex min-h-[70dvh] items-center justify-center py-10">
      <motion.form
        onSubmit={(e) => { e.preventDefault(); if (key.trim()) { saveConfig(getConfig().url, key); onUnlock() } }}
        initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 180, damping: 20 }}
        className="glass glow-border w-full max-w-md space-y-4 p-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-200"><KeyRound size={26} /></div>
        <h1 className="text-2xl font-bold">أهلاً يا أحمد</h1>
        <p className="text-sm leading-relaxed text-white/60">دخّل المفتاح مرة واحدة على الجهاز ده، وبعدها الموقع هيفتح على طول.</p>
        <input value={key} onChange={(e) => setKey(e.target.value)} dir="ltr" autoComplete="current-password" type="password" placeholder="APP_KEY"
          className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-center text-sm outline-none focus:border-cyan-300/50" />
        {wrong && <p className="text-sm text-rose-300">المفتاح ده مش صح، جرّب تاني.</p>}
        <button className="w-full rounded-xl bg-violet-500/90 py-3 font-semibold hover:bg-violet-500">دخول</button>
        <p className="text-xs leading-relaxed text-white/40">أسهل طريقة: افتح "رابط الدخول السريع" من الإعدادات على جهاز داخل قبل كده، وابعته لنفسك.</p>
      </motion.form>
    </div>
  )
}
