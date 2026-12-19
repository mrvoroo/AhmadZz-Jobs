import { useState } from 'react'
import { Bell, Copy, KeyRound, LogOut, RefreshCw, Send, Share2 } from 'lucide-react'
import { clearConfig, DEFAULT_API_URL, getConfig, loginLink, post, saveConfig } from '../lib/api'
import { Modal } from './ui'

export function Settings({ open, onClose, onSaved, onLogout, toast, telegram }: { open: boolean; onClose: () => void; onSaved: () => void; onLogout: () => void; toast: (t: string) => void; telegram?: boolean }) {
  const c = getConfig()
  const [url, setUrl] = useState(c.url === DEFAULT_API_URL ? '' : c.url)
  const [adv, setAdv] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tgToken, setTgToken] = useState('')
  const [tgMsg, setTgMsg] = useState('')
  const [tgBusy, setTgBusy] = useState(false)

  async function connectTelegram() {
    setTgBusy(true)
    setTgMsg('')
    try {
      const r = await post('connectTelegram', { token: tgToken.trim() })
      if (r.ok) { setTgMsg(''); setTgToken(''); toast('تيليجرام اتربط، بصّ على البوت'); onSaved() }
      else if (r.error === 'no_chat') setTgMsg(`افتح البوت @${r.bot} في تيليجرام، ودوس "ابدأ" (Start)، وبعدين ارجع هنا ودوس "اربط" تاني.`)
      else setTgMsg('التوكن ده مش صح. انسخه تاني من رسالة BotFather كامل.')
    } catch { setTgMsg('حصلت مشكلة في الاتصال، جرّب تاني.') } finally { setTgBusy(false) }
  }
  const btn = 'inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm hover:bg-white/15 disabled:opacity-50'

  async function enableNotifications() {
    if (!('Notification' in window)) return toast('المتصفح ده مبيدعمش الإشعارات')
    const p = await Notification.requestPermission()
    toast(p === 'granted' ? 'الإشعارات اشتغلت' : 'الإشعارات مقفولة من المتصفح')
  }

  async function shareLink() {
    const link = loginLink()
    if (navigator.share) {
      try { await navigator.share({ title: 'AhmadZz Jobs', text: 'رابط الدخول السريع (متبعتوش لحد):', url: link }); return } catch { /* cancelled */ }
    }
    await navigator.clipboard.writeText(link)
    toast('اتنسخ الرابط')
  }

  return (
    <Modal open={open} onClose={onClose} title="الإعدادات">
      <div className="space-y-5">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold"><KeyRound size={16} />الدخول من أي جهاز</div>
          <p className="text-xs leading-relaxed text-white/55">ابعت لنفسك رابط الدخول السريع (واتساب أو إيميل)، وافتحه على الموبايل أو أي متصفح مرة واحدة. بعدها الموقع هيفتح على طول من غير ما تكتب حاجة. الرابط فيه مفتاحك، فمتبعتوش لحد.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={shareLink} className="inline-flex items-center gap-2 rounded-xl bg-violet-500/85 px-4 py-2.5 text-sm font-semibold hover:bg-violet-500"><Share2 size={15} />شارك رابط الدخول</button>
            <button onClick={async () => { await navigator.clipboard.writeText(loginLink()); toast('اتنسخ الرابط') }} className={btn}><Copy size={15} />انسخ الرابط</button>
            <button onClick={() => { clearConfig(); onClose(); onLogout() }} className={btn}><LogOut size={15} />خروج من الجهاز ده</button>
          </div>
        </div>
        <div className="space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><Send size={16} />إشعارات تيليجرام {telegram ? <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-xs text-emerald-200">متربط</span> : <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs text-amber-200">مش متربط</span>}</div>
          {!telegram && (
            <ol className="list-decimal space-y-1 ps-5 text-xs leading-relaxed text-white/60">
              <li>افتح تيليجرام وابحث عن <b dir="ltr">@BotFather</b> ودوس ابدأ.</li>
              <li>ابعتله <b dir="ltr">/newbot</b>، واختار أي اسم، وبعدين اسم مستخدم ينتهي بـ <b dir="ltr">bot</b>.</li>
              <li>هيبعتلك توكن طويل. انسخه والصقه هنا تحت.</li>
              <li>افتح البوت الجديد ودوس ابدأ، وبعدين دوس "اربط".</li>
            </ol>
          )}
          <div className="flex gap-2">
            <input value={tgToken} onChange={(e) => setTgToken(e.target.value)} dir="ltr" type="password" autoComplete="off" placeholder={telegram ? 'لو عايز تغيّر البوت، الصق توكن جديد' : 'توكن البوت'}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-cyan-300/50" />
            <button disabled={tgBusy || (!tgToken.trim() && !telegram)} onClick={connectTelegram} className="rounded-xl bg-sky-500/85 px-4 py-2.5 text-sm font-semibold hover:bg-sky-500 disabled:opacity-50">{tgBusy ? '...' : 'اربط'}</button>
          </div>
          {tgMsg && <p className="rounded-xl bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-100">{tgMsg}</p>}
        </div>
        <div className="space-y-2 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><Bell size={16} />الإشعارات والإيميل</div>
          <div className="flex flex-wrap gap-2">
            <button onClick={enableNotifications} className={btn}>فعّل إشعارات المتصفح</button>
            {telegram && <button onClick={async () => { const r = await post('testNotify'); toast(r.ok ? 'اتبعت إشعار تجربة على تيليجرام' : 'فيه مشكلة في الإشعارات') }} className={btn}>جرّب إشعار تيليجرام</button>}
            <button disabled={busy} onClick={async () => { setBusy(true); toast('بيراجع الإيميل...'); try { const r = await post('checkNow'); toast(r.ok ? (r.added ? `لقى ${r.added} إيميل جديد` : 'مفيش إيميلات جديدة') : 'حصلت مشكلة') } finally { setBusy(false); onSaved() } }} className={btn}><RefreshCw size={14} />افحص الإيميل دلوقتي</button>
          </div>
          <p className="text-xs leading-relaxed text-white/45">الإيميل بيتفحص لوحده كل 10 دقايق. إشعار تيليجرام بيوصلك حتى لو الموقع مقفول. إشعار المتصفح بيشتغل بس طول ما الموقع مفتوح.</p>
        </div>
        <div className="border-t border-white/10 pt-3">
          <button onClick={() => setAdv(!adv)} className="text-xs text-white/40 hover:text-white/70">إعدادات متقدمة</button>
          {adv && (
            <div className="mt-2 space-y-2">
              <input className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs outline-none" dir="ltr" placeholder={DEFAULT_API_URL} value={url} onChange={(e) => setUrl(e.target.value)} />
              <button onClick={() => { saveConfig(url, getConfig().key); onSaved(); toast('اتحفظ') }} className={btn}>حفظ رابط مختلف</button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
