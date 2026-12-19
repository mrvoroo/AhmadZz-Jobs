import { useState } from 'react'
import { Bell, Copy, KeyRound, LogOut, RefreshCw, Share2 } from 'lucide-react'
import { clearConfig, DEFAULT_API_URL, getConfig, loginLink, post, saveConfig } from '../lib/api'
import { Modal } from './ui'

export function Settings({ open, onClose, onSaved, onLogout, toast }: { open: boolean; onClose: () => void; onSaved: () => void; onLogout: () => void; toast: (t: string) => void }) {
  const c = getConfig()
  const [url, setUrl] = useState(c.url === DEFAULT_API_URL ? '' : c.url)
  const [adv, setAdv] = useState(false)
  const [busy, setBusy] = useState(false)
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
        <div className="space-y-2 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><Bell size={16} />الإشعارات والإيميل</div>
          <div className="flex flex-wrap gap-2">
            <button onClick={enableNotifications} className={btn}>فعّل إشعارات المتصفح</button>
            <button onClick={async () => { const r = await post('testNotify'); toast(r.ok ? 'اتبعت إشعار تجربة على تيليجرام' : 'فيه مشكلة في الإشعارات') }} className={btn}>جرّب إشعار تيليجرام</button>
            <button disabled={busy} onClick={async () => { setBusy(true); toast('بيراجع الإيميل...'); try { const r = await post('checkNow'); toast(r.ok ? (r.added ? `لقى ${r.added} إيميل جديد` : 'مفيش إيميلات جديدة') : 'حصلت مشكلة') } finally { setBusy(false); onSaved() } }} className={btn}><RefreshCw size={14} />افحص الإيميل دلوقتي</button>
          </div>
          <p className="text-xs leading-relaxed text-white/45">الإيميل بيتفحص لوحده كل 10 دقايق. إشعار تيليجرام بيوصلك حتى لو الموقع مقفول، وإشعار المتصفح بيشتغل طول ما الموقع مفتوح.</p>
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
