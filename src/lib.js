import { createClient } from '@supabase/supabase-js'
export const VARIANT = 'rounds'
import cfg from './data/config.json'

export const sb = createClient(cfg.url, cfg.key)

const LS = (k, v) => {
  try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)) } catch { return null }
}
export { LS }

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16) }))

let player = LS('fz_player')
let queue = LS('fz_queue') || []
let playerSynced = !!LS('fz_player_synced')
let busy = false

export const getPlayer = () => player
export function setPlayer(p) { player = p; LS('fz_player', p); playerSynced = false; LS('fz_player_synced', false); flush() }

async function flush() {
  if (busy || !player) return
  busy = true
  try {
    if (!playerSynced) {
      const { error } = await sb.from('players').insert({ id: player.id, name: player.name, segment: player.segment || null })
      if (!error || error.code === '23505') { playerSynced = true; LS('fz_player_synced', true) } else return
    }
    while (queue.length) {
      const batch = queue.slice(0, 25)
      const byTable = {}
      batch.forEach(r => { (byTable[r.t] ||= []).push(r.row) })
      for (const [t, rows] of Object.entries(byTable)) {
        const { error } = await sb.from(t).insert(rows)
        if (error) throw error
      }
      queue = queue.slice(batch.length); LS('fz_queue', queue)
    }
  } catch (e) { /* retry later */ } finally { busy = false }
}
setInterval(flush, 3000)

export function log(kind, o = {}) {
  if (!player) return
  const { set_id = null, item_id = null, correct = null, ms = null, ...rest } = o
  const payload = { v: VARIANT, ...rest }
  queue.push({ t: 'events', row: { player_id: player.id, kind, set_id, item_id, correct, ms, payload } })
  LS('fz_queue', queue); flush()
}
export function saveLine(set_id, body) { if (!player || !body) return; queue.push({ t: 'lines', row: { player_id: player.id, set_id, body } }); LS('fz_queue', queue); flush() }
export function savePick(set_id, item, why) { if (!player || !item) return; queue.push({ t: 'picks', row: { player_id: player.id, set_id, item, why: why || null } }); LS('fz_queue', queue); flush() }

export const shuffle = (a, seed) => {
  const r = [...a]; let s = seed || Math.random() * 1e9
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[r[i], r[j]] = [r[j], r[i]] }
  return r
}
export const hash = str => { let h = 7; for (const c of str) h = (h * 31 + c.charCodeAt(0)) % 1e9; return h }
export function saveRequest(body) { if (!player || !body) return; queue.push({ t: 'requests', row: { player_id: player.id, body } }); LS('fz_queue', queue); flush() }
