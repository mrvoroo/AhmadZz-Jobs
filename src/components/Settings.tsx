import { useState } from 'react'
import { Bell, Link2, LogOut, RefreshCw } from 'lucide-react'
import { clearConfig, getConfig, post, saveConfig } from '../lib/api'
import { Modal } from './ui'

export function Settings({ open, onClose, onSaved, toast }: { open: boolean; onClose: () => void; onSaved: () => void; toast: (t: string) => void }) {
  const c = getConfig()
  const [url, setUrl] = useState(c.url)
  const [key, setKey] = useState(c.key)
  const field = 'w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-cyan-300/50'

  async function enableNotifications() {
    if (!('Notification' in window)) return toast('المتصفح ده مبيدعمش الإشعارات')
    const p = await Notification.requestPermission()
    toast(p === 'granted' ? 'الإشعارات اشتغلت' : 'الإشعارات مقفولة من المتصفح')
  }

  return (
    <Modal open={open} onClose={onClose} title="الإعدادات">
      <div className="space-y-5">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold"><Link2 size={16} />الربط بقاعدة البيانات</div>
          <input className={field} dir="ltr" placeholder="https://script.google.com/macros/s/.../exec" value={url} onChange={(e) => setUrl(e.target.value)} />
          <input className={field} dir="ltr" placeholder="APP_KEY" value={key} onChange={(e) => setKey(e.target.value)} type="password" />
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { saveConfig(url, key); onSaved(); onClose() }} className="rounded-xl bg-violet-500/85 px-4 py-2.5 text-sm font-semibold hover:bg-violet-500">حفظ والربط</button>
            {c.url && <button onClick={() => { clearConfig(); setUrl(''); setKey(''); onSaved() }} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm"><LogOut size={15} />فك الربط</button>}
          </div>
          <p className="text-xs leading-relaxed text-white/45">الرابط والمفتاح بيتحفظوا على الجهاز ده بس، ومش موجودين في كود الموقع.</p>
        </div>
        <div className="space-y-2 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><Bell size={16} />الإشعارات</div>
          <div className="flex flex-wrap gap-2">
            <button onClick={enableNotifications} className="rounded-xl bg-white/10 px-4 py-2.5 text-sm hover:bg-white/15">فعّل إشعارات المتصفح</button>
            <button onClick={async () => { const r = await post('testNotify'); toast(r.ok ? 'اتبعت إشعار تجربة على تيليجرام' : 'فيه مشكلة في الإشعارات') }} className="rounded-xl bg-white/10 px-4 py-2.5 text-sm hover:bg-white/15">جرّب إشعار تيليجرام</button>
            <button onClick={async () => { toast('بيراجع الإيميل...'); const r = await post('checkNow'); toast(r.ok ? 'خلص فحص الإيميل' : 'حصلت مشكلة') ; onSaved() }} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm hover:bg-white/15"><RefreshCw size={14} />افحص الإيميل دلوقتي</button>
          </div>
          <p className="text-xs leading-relaxed text-white/45">إشعار تيليجرام بيوصلك حتى لو الموقع مقفول. إشعار المتصفح بيشتغل طول ما الموقع مفتوح.</p>
        </div>
      </div>
    </Modal>
  )
}
