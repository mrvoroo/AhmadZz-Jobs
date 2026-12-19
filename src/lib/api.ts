import type { Payload } from './types'
import { demoData } from './demo'

const LS_URL = 'azj.apiUrl'
const LS_KEY = 'azj.key'
const LS_CACHE = 'azj.cache'

export function getConfig() {
  try {
    return { url: localStorage.getItem(LS_URL) || '', key: localStorage.getItem(LS_KEY) || '' }
  } catch {
    return { url: '', key: '' }
  }
}

export function saveConfig(url: string, key: string) {
  try {
    localStorage.setItem(LS_URL, url.trim())
    localStorage.setItem(LS_KEY, key.trim())
  } catch {
    /* storage may be unavailable */
  }
}

export function clearConfig() {
  try {
    localStorage.removeItem(LS_URL)
    localStorage.removeItem(LS_KEY)
    localStorage.removeItem(LS_CACHE)
  } catch {
    /* ignore */
  }
}

export function isConfigured() {
  const c = getConfig()
  return Boolean(c.url && c.key)
}

export function cached(): Payload | null {
  try {
    const raw = localStorage.getItem(LS_CACHE)
    return raw ? (JSON.parse(raw) as Payload) : null
  } catch {
    return null
  }
}

export async function fetchData(): Promise<{ data: Payload; demo: boolean }> {
  const { url, key } = getConfig()
  if (!url || !key) return { data: demoData(), demo: true }
  const res = await fetch(`${url}?action=data&key=${encodeURIComponent(key)}`, { redirect: 'follow' })
  const j = await res.json()
  if (!j.ok) throw new Error(j.error || 'failed')
  try {
    localStorage.setItem(LS_CACHE, JSON.stringify(j.data))
  } catch {
    /* ignore */
  }
  return { data: j.data as Payload, demo: false }
}

export async function post(action: string, body: Record<string, unknown> = {}) {
  const { url, key } = getConfig()
  if (!url || !key) return { ok: true, demo: true }
  // text/plain keeps this a "simple" request, so Apps Script needs no CORS preflight.
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ key, action, ...body }),
    redirect: 'follow',
  })
  return res.json()
}
