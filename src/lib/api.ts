import type { Payload } from './types'

// The Apps Script address is public on its own: without the key it returns nothing.
export const DEFAULT_API_URL =
  'https://script.google.com/macros/s/AKfycbzbaShz7zfHv7lBK3Q0sC8TusAodGDIkpj3ZBlDKqa4B4ku17j4M1mpUqBq-E0oW4S7dg/exec'

const LS_URL = 'azj.apiUrl'
const LS_KEY = 'azj.key'
const LS_CACHE = 'azj.cache'
const COOKIE = 'azj_key'

function readCookie(name: string) {
  const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'))
  return m ? decodeURIComponent(m[1]) : ''
}

// Saved in localStorage AND a long-lived cookie: iPhone copies cookies into a home-screen app, not localStorage.
function writeKey(key: string) {
  try { localStorage.setItem(LS_KEY, key) } catch { /* ignore */ }
  const path = location.pathname.replace(/[^/]*$/, '') || '/'
  document.cookie = `${COOKIE}=${encodeURIComponent(key)}; max-age=${60 * 60 * 24 * 400}; path=${path}; SameSite=Lax; Secure`
}

/** Reads "#key=..." from a quick-login link, saves it, and removes it from the address bar. */
export function consumeLoginLink() {
  const m = location.hash.match(/key=([A-Za-z0-9_-]{6,})/)
  if (!m) return false
  writeKey(m[1])
  history.replaceState(null, '', location.pathname + location.search)
  return true
}

export function getConfig() {
  let url = '', key = ''
  try {
    url = localStorage.getItem(LS_URL) || ''
    key = localStorage.getItem(LS_KEY) || ''
  } catch { /* ignore */ }
  if (!key) {
    key = readCookie(COOKIE)
    if (key) try { localStorage.setItem(LS_KEY, key) } catch { /* ignore */ }
  } else if (!readCookie(COOKIE)) {
    writeKey(key)
  }
  return { url: url || DEFAULT_API_URL, key }
}

export function saveConfig(url: string, key: string) {
  try {
    if (url.trim() && url.trim() !== DEFAULT_API_URL) localStorage.setItem(LS_URL, url.trim())
    else localStorage.removeItem(LS_URL)
  } catch { /* ignore */ }
  writeKey(key.trim())
}

export function clearConfig() {
  try {
    localStorage.removeItem(LS_URL)
    localStorage.removeItem(LS_KEY)
    localStorage.removeItem(LS_CACHE)
  } catch { /* ignore */ }
  document.cookie = `${COOKIE}=; max-age=0; path=${location.pathname.replace(/[^/]*$/, '') || '/'}`
}

export function hasKey() {
  return Boolean(getConfig().key)
}

export function loginLink() {
  const { key } = getConfig()
  return `${location.origin}${location.pathname}#key=${key}`
}

export function cached(): Payload | null {
  if (!hasKey()) return null
  try {
    const raw = localStorage.getItem(LS_CACHE)
    return raw ? (JSON.parse(raw) as Payload) : null
  } catch {
    return null
  }
}

export class AuthError extends Error {}

export async function fetchData(): Promise<Payload> {
  const { url, key } = getConfig()
  if (!key) throw new AuthError('no key')
  const res = await fetch(`${url}?action=data&key=${encodeURIComponent(key)}&t=${Date.now()}`, { redirect: 'follow' })
  const j = await res.json()
  if (!j.ok) throw j.error === 'unauthorized' ? new AuthError('unauthorized') : new Error(j.error || 'failed')
  try { localStorage.setItem(LS_CACHE, JSON.stringify(j.data)) } catch { /* ignore */ }
  return j.data as Payload
}

export async function post(action: string, body: Record<string, unknown> = {}) {
  const { url, key } = getConfig()
  // text/plain keeps this a "simple" request, so Apps Script needs no CORS preflight.
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ key, action, ...body }),
    redirect: 'follow',
  })
  return res.json()
}
