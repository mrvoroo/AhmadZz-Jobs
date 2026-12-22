import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion, useScroll, useSpring } from 'motion/react'
import { BarChart3, Briefcase, Building2, Home, Inbox as InboxIcon, RefreshCw, Settings as SettingsIcon } from 'lucide-react'
import Lenis from 'lenis'
import type { Application, Email, Payload } from './lib/types'
import { AuthError, cached, consumeLoginLink, fetchData, hasKey, post } from './lib/api'
import { Lock } from './components/Lock'
import { Hero, Pipeline } from './components/Overview'
import { Charts, Ranking } from './components/Analytics'
import { Jobs, JobSheet } from './components/Jobs'
import { Inbox, Timeline, who } from './components/Inbox'
import { Settings } from './components/Settings'
import { Companies } from './components/Companies'
import { Section, Toast } from './components/ui'

const NAV = [
  { id: 'home', label: 'الرئيسية', icon: Home },
  { id: 'companies', label: 'الشركات', icon: Building2 },
  { id: 'jobs', label: 'الوظايف', icon: Briefcase },
  { id: 'inbox', label: 'الإيميلات', icon: InboxIcon },
  { id: 'analytics', label: 'التحليلات', icon: BarChart3 },
]

export default function App() {
  const [linked] = useState(() => consumeLoginLink())
  const [data, setData] = useState<Payload | null>(cached())
  const [locked, setLocked] = useState(() => !hasKey())
  const [wrongKey, setWrongKey] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<Application | null>(null)
  const [settings, setSettings] = useState(false)
  const [toastText, setToastText] = useState<string | null>(null)
  const [tab, setTab] = useState(() => localStorage.getItem('tab') || 'home')
  const seen = useRef<Set<string> | null>(null)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 })

  const toast = useCallback((t: string) => {
    setToastText(t)
    window.setTimeout(() => setToastText(null), 2600)
  }, [])

  const load = useCallback(async () => {
    if (!hasKey()) { setLocked(true); setLoading(false); return }
    setLoading(true)
    try {
      const d = await fetchData()
      setData(d)
      setLocked(false)
      setWrongKey(false)
      setError('')
      const ids = new Set(d.emails.map((e) => e.ID))
      if (seen.current) {
        const fresh = d.emails.filter((e) => !seen.current!.has(e.ID) && e.Category !== 'Confirmation')
        if (fresh.length) {
          toast(`وصلك ${fresh.length} إيميل جديد`)
          if ('Notification' in window && Notification.permission === 'granted') {
            const reg = await navigator.serviceWorker?.getRegistration()
            const body = fresh.map((e) => `${who(e)}: ${e.Subject}`).join('\n')
            if (reg) reg.showNotification('AhmadZz Jobs', { body, icon: './icons/icon-192.png', tag: 'mail' })
            else new Notification('AhmadZz Jobs', { body })
          }
        }
      }
      seen.current = ids
    } catch (err) {
      if (err instanceof AuthError) { setLocked(true); setWrongKey(hasKey()); setData(null) }
      else setError('مقدرتش أوصل لقاعدة البيانات دلوقتي. هحاول تاني لوحدي، أو دوس زرار التحديث.')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    if (linked) toast('اتسجّل دخولك على الجهاز ده')
  }, [linked, toast])

  useEffect(() => {
    load()
    const t = window.setInterval(load, 120000)
    const onVis = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVis)
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [load])

  useEffect(() => {
    if (reduce) return
    const lenis = new Lenis({ lerp: 0.1, smoothWheel: true })
    let raf = 0
    const loop = (t: number) => { lenis.raf(t); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); lenis.destroy() }
  }, [reduce])

  const apps = data?.applications || []
  const emails = data?.emails || []

  async function changeStatus(a: Application, status: string) {
    setData((d) => d && { ...d, applications: d.applications.map((x) => (x.ID === a.ID ? { ...x, Status: status } : x)) })
    setSelected((s) => (s ? { ...s, Status: status } : s))
    const r = await post('setStatus', { id: a.ID, status })
    toast(r.ok ? 'اتحدّثت الحالة' : 'محصلش تحديث، جرّب تاني')
  }

  async function sendReply(e: Email, text: string) {
    const r = await post('sendReply', { emailId: e.ID, text })
    if (r.ok) setData((d) => d && { ...d, emails: d.emails.map((x) => (x.ID === e.ID ? { ...x, ReplyStatus: 'Sent', DraftText: text } : x)) })
    toast(r.ok ? 'الرد اتبعت' : 'الرد متبعتش: ' + (r.error || ''))
  }

  async function skipReply(e: Email) {
    setData((d) => d && { ...d, emails: d.emails.map((x) => (x.ID === e.ID ? { ...x, ReplyStatus: 'Not needed' } : x)) })
    await post('skipReply', { emailId: e.ID })
  }

  const go = (id: string) => { setTab(id); localStorage.setItem('tab', id); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }) }

  return (
    <div className="relative min-h-dvh pb-28 sm:pb-12">
      <div className="aurora" aria-hidden><span className="b1" /><span className="b2" /><span className="b3" /></div>
      <div className="grid-fade" aria-hidden />
      <div className="grain" aria-hidden />
      <motion.div className="fixed inset-x-0 top-0 z-50 h-0.5 origin-right bg-gradient-to-l from-violet-500 via-cyan-400 to-emerald-300" style={{ scaleX: progress }} />

      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#07060f]/70 backdrop-blur-xl" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <img src="./favicon.svg" alt="" className="h-8 w-8" />
          <div className="font-display text-lg font-bold tracking-tight" style={{ fontFamily: 'Space Grotesk' }}>AhmadZz <span className="text-gradient">Jobs</span></div>
          <nav className="ms-6 hidden gap-1 sm:flex">
            {NAV.map((n) => <button key={n.id} onClick={() => go(n.id)} className={`rounded-lg px-3 py-1.5 text-sm hover:bg-white/5 hover:text-white ${tab === n.id ? 'bg-white/10 text-white' : 'text-white/65'}`}>{n.label}</button>)}
          </nav>
          <div className="ms-auto flex items-center gap-1">
            <motion.button onClick={load} aria-label="تحديث" animate={loading && !reduce ? { rotate: 360 } : { rotate: 0 }} transition={loading ? { repeat: Infinity, duration: 1, ease: 'linear' } : {}} className="rounded-full p-2 text-white/70 hover:bg-white/10"><RefreshCw size={18} /></motion.button>
            {!locked && <button onClick={() => setSettings(true)} aria-label="الإعدادات" className="rounded-full p-2 text-white/70 hover:bg-white/10"><SettingsIcon size={18} /></button>}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-14 px-4">
        {locked && <Lock wrong={wrongKey} onUnlock={() => { setLocked(false); load() }} />}
        {!locked && error && <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">{error}</div>}
        {!locked && tab === 'home' && <div className="pt-2">
          {data ? <Hero apps={apps} emails={emails} /> : <div className="shimmer mt-6 h-64 rounded-3xl" />}
        </div>}
        {!locked && data && (
          <>
            {tab === 'home' && <>
              <Section title="مراحل التقديم" hint="كل وظيفة واقفة فين دلوقتي"><Pipeline apps={apps} /></Section>
              <Section title="آخر نشاط"><Timeline items={data.activity} /></Section>
            </>}
            {tab === 'companies' && <Section title="الشركات" hint="كل شركة والوظايف اللي قدمنا عليها عندها وآخر رد منها"><Companies apps={apps} emails={emails} onOpen={setSelected} /></Section>}
            {tab === 'jobs' && <Section title="كل التقديمات" hint={`${apps.length} وظيفة`}><Jobs apps={apps} onOpen={setSelected} /></Section>}
            {tab === 'inbox' && <Section title="الإيميلات والردود" hint="كل إيميل متعلق بتقديماتك، ومكتوب فيه الشركة قررت إيه. اللي محتاج رد معاه مسودة جاهزة"><Inbox emails={emails} onSend={sendReply} onSkip={skipReply} /></Section>}
            {tab === 'analytics' && <>
              <Section title="أعلى الوظايف توافقًا معاك" hint="مترتبة بدرجة التوافق مع خبرتك"><Ranking apps={apps} onOpen={setSelected} /></Section>
              <Section title="التحليلات"><Charts apps={apps} /></Section>
            </>}
            <p className="pb-6 text-center text-xs text-white/35">آخر تحديث <span className="num">{String(data.updatedAt).slice(0, 16).replace('T', ' ')}</span></p>
          </>
        )}
      </main>

      {!locked && <nav className="fixed inset-x-3 bottom-3 z-40 sm:hidden" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="glass grid grid-cols-5 p-1.5" style={{ background: 'rgba(16,14,32,.82)' }}>
          {NAV.map((n) => {
            const badge = n.id === 'inbox' ? emails.filter((e) => e.ReplyStatus === 'Pending').length : 0
            return (
              <button key={n.id} onClick={() => go(n.id)} className={`relative flex flex-col items-center gap-0.5 rounded-xl py-2 text-[11px] active:bg-white/10 ${tab === n.id ? 'bg-white/10 text-white' : 'text-white/60'}`}>
                <n.icon size={20} />
                {n.label}
                {badge > 0 && <span className="absolute end-3 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-400 px-1 text-[10px] font-bold text-black">{badge}</span>}
              </button>
            )
          })}
        </div>
      </nav>}

      <JobSheet app={selected} onClose={() => setSelected(null)} onStatus={changeStatus} />
      <Settings open={settings} onClose={() => setSettings(false)} onSaved={load} onLogout={() => { setData(null); setLocked(true); setWrongKey(false) }} toast={toast} telegram={data?.telegram} />
      <Toast text={toastText} />
    </div>
  )
}
