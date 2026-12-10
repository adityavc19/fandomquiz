import { useEffect, useMemo, useRef, useState } from 'react'
import { toPng } from 'html-to-image'
import SETS from './data/sets.json'
import SEEDS from './data/seed_lines.json'
import COVERS from './data/covers.json'
import { sb, LS, uuid, log, saveLine, savePick, saveRequest, setPlayer, getPlayer, shuffle, hash } from './lib'

const ARTIST = { four_tet: 'Four Tet', bonobo: 'Bonobo', rufus_du_sol: 'RÜFÜS DU SOL', tame_impala: 'Tame Impala', fred_again: 'Fred again..' }
const coverFor = (setId, title) => COVERS[(ARTIST[setId] || '') + '|' + title]
function Cov({ src, size = 44, r = 6 }) {
  const [bad, setBad] = useState(false)
  if (!src || bad) return null
  return <img className="cov" src={src} alt="" loading="lazy" width={size} height={size} style={{ borderRadius: r }} onError={() => setBad(true)} />
}

const IC = {
  film: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4" /></>,
  music: <><path d="M9 18V6l11-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>,
  dune: <><circle cx="12" cy="9" r="4" /><path d="M2 20c3-4 6-4 9-2s6 2 11-3" /></>,
  digger: <><path d="M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z" /></>,
  whose_film: <><rect x="3" y="7" width="13" height="10" rx="2" /><path d="M16 11l5-3v8l-5-3" /></>,
  world_cinema: <><path d="M8 4h8v4a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 12v4M8 20h8M10 16h4v4h-4z" /></>,
  indian_remakes: <><path d="M4 9h13l-3-3M20 15H7l3 3" /></>,
}
const Icon = ({ n, s = 20 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>{IC[n]}</svg>
const LATEST = { tame_impala: 'Deadbeat', four_tet: 'Three', bonobo: 'Fragments', rufus_du_sol: 'Inhale / Exhale', fred_again: 'ten days' }
const KEYS = ['#968ef1', '#eb7d81', '#c9f56c']
const keyOf = s => KEYS[Math.max(0, SETS.findIndex(x => x.id === s.id)) % 3]
function CountUp({ to, ms = 1400 }) {
  const [v, setV] = useState(0)
  useEffect(() => { let r, t0; const f = t => { t0 ??= t; const p = Math.min((t - t0) / ms, 1); setV(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) r = requestAnimationFrame(f) }; r = requestAnimationFrame(f); return () => cancelAnimationFrame(r) }, [to])
  return v
}
const DONE = () => LS('fr_done') || {}
const markDone = (id, r) => { const d = DONE(), o = d[id], pc = x => x && x.total ? x.score / x.total : -1; d[id] = pc(o) > pc(r) ? { ...o, last: r } : r; LS('fr_done', d) }
const pctOf = r => r && r.total ? r.score / r.total : null
function ratingOf(setId) {
  const done = DONE(), rs = ROUNDS.filter(r => r.set.id === setId)
  const played = rs.filter(r => done[r.id]), g = played.map(r => done[r.id]).filter(x => x.total)
  return { done: played.length, of: rs.length, score: g.length ? g.reduce((a, x) => a + x.score, 0) : null, max: g.reduce((a, x) => a + x.total, 0) }
}
const chunk = arr => { const n = arr.length, k = Math.max(1, Math.round(n / 4)), out = []; let i = 0; for (let j = 0; j < k; j++) { const sz = Math.ceil((n - i) / (k - j)); out.push(arr.slice(i, i + sz)); i += sz } return out }
const ROUNDS = (() => {
  const all = []
  SETS.forEach(s => {
    const qs = s.screens.filter(x => x.kind === 'question')
    const rest = s.screens.filter(x => x.kind !== 'question' && x.kind !== 'card' && (x.kind !== 'feed' || SEEDS.length))
    const list = []
    chunk(qs).forEach(steps => list.push({ steps, label: 'Quiz' }))
    if (s.lifeline) list.push({ steps: [{ kind: 'lifeline', id: s.id + '_life' }], label: 'Guess the word' })
    if (s.round) list.push({ steps: [{ kind: 'round', id: s.id + '_round' }], label: 'Find them' })
    if (rest.length) list.push({ steps: rest, label: s.id === 'digger' ? 'Your take' : 'Your loop' })
    list.forEach((r, i) => all.push({ ...r, id: `${s.id}-${i + 1}`, set: s, n: i + 1, of: list.length }))
  })
  return all
})()
function feedOrder(pid) {
  const order = shuffle(SETS.map(s => s.id), hash(pid || 'x'))
  const out = []
  for (let i = 1; i <= 8; i++) order.forEach(id => { const r = ROUNDS.find(x => x.id === `${id}-${i}`); if (r) out.push(r) })
  return out
}
const today = () => new Date().toLocaleDateString('en-CA')
const fmtDay = d => new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
function dailyRound(day) {
  const pool = SETS.flatMap(s => s.screens.filter(x => x.kind === 'question' && x.format !== 'match' && x.format !== 'order').map(q => ({ q, s })))
  const picked = [], seen = new Set()
  shuffle(pool, hash('daily' + day)).forEach(p => { if (picked.length < 5 && !seen.has(p.s.id)) { seen.add(p.s.id); picked.push(p) } })
  return { id: 'daily-' + day, label: 'Today', daily: day, steps: picked.map(p => ({ ...p.q, _set: p.s.id })), set: { id: 'daily', title: 'Daily · ' + fmtDay(day), medium: 'mixed' } }
}
const findRound = id => id.startsWith('daily-') ? dailyRound(id.slice(6)) : ROUNDS.find(r => r.id === id)
const sizeOf = R => R.kind === 'group' ? Object.values(R.groups)[0].length : R.targets.length

export default function App() {
  const [route, setRoute] = useState(location.hash)
  const [player, setP] = useState(getPlayer())
  const [play, setPlay] = useState(null)
  const [pending, setPending] = useState(null)
  const entry = window.__ENTRY && SETS.some(x => x.id === window.__ENTRY) ? window.__ENTRY : null
  const [tab, setTab] = useState(entry ? 'games' : 'home')
  const [artist, setArtist] = useState(entry)
  const openArtist = id => { setTab('games'); setArtist(id); scrollTo(0, 0) }
  const start = pl => player ? setPlay(pl) : setPending(pl)
  const [, bump] = useState(0)
  useEffect(() => { const h = () => setRoute(location.hash); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h) }, [])
  useEffect(() => {
    if (!player) return
    log('visit', { day: today(), ...(entry ? { src: entry } : {}) })
    const v = () => { if (document.visibilityState === 'hidden') log('leave', { set_id: play?.round.set.id || null, step: window.__step || null }) }
    document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v)
  }, [player, play])
  useEffect(() => {
    const m = route.match(/^#\/c\/([^/]+)\/(\d+)\/(\d+)\/(.*)$/)
    if (!m) return
    const r = findRound(m[1])
    history.replaceState(null, '', location.pathname); setRoute('')
    if (r) { log('challenge_open', { item_id: r.id }); start({ round: r, ctx: 'feed', ch: { score: +m[2], total: +m[3], name: decodeURIComponent(m[4]) } }) }
  }, [route, player])
  if (route.startsWith('#/results')) return <Results />
  if (!player && pending) return <NameGate onBack={() => setPending(null)} onDone={p => { p = entry ? { ...p, segment: entry } : p; setPlayer(p); setP(p); setPlay(pending); setPending(null) }} />
  const next = cur => {
    const done = DONE()
    let r = cur.ctx === 'subject' ? ROUNDS.find(x => x.set.id === cur.round.set.id && !done[x.id]) : null
    const ctx = r ? 'subject' : 'feed'
    if (!r && cur.ctx === 'subject') { setPlay(null); bump(x => x + 1); scrollTo(0, 0); return }
    r ||= feedOrder(player?.id).find(x => !done[x.id] && (!cur.medium || x.set.medium === cur.medium))
    setPlay(r ? { round: r, ctx, medium: cur.medium } : null); bump(x => x + 1); scrollTo(0, 0)
  }
  if (play) return <RoundRunner key={play.round.id} {...play} onExit={() => { setPlay(null); bump(x => x + 1) }} onNext={() => next(play)} />
  const go = t => { setTab(t); setArtist(null); scrollTo(0, 0) }
  const focus = entry && artist === entry && ratingOf(entry).done === 0 // arrived by an artist link, nothing played yet: show only that artist
  return <><div style={{ paddingBottom: focus ? 24 : 76 }}>
    {tab === 'home' && <Home player={player} onPlay={p => { setArtist(null); start(p) }} onOpen={openArtist} onGames={() => go('games')} />}
    {tab === 'games' && (artist ? <ArtistPage id={artist} player={player} onBack={focus ? null : () => setArtist(null)} onPlay={start} /> : <Games onOpen={openArtist} />)}
    {tab === 'you' && <You player={player} onOpen={openArtist} />}
  </div>{!focus && <Tabs tab={tab} onTab={go} />}</>
}

function NameGate({ onDone, onBack }) {
  const [name, setName] = useState('')
  const go = () => name.trim() && onDone({ id: uuid(), name: name.trim() })
  return <div className="app">
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <h1 className="hero">What's your full name?</h1>
      <input type="text" autoFocus placeholder="Full name" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} maxLength={40} />
      <button className="btn" disabled={!name.trim()} onClick={go}>Start</button>
      <button className="link" onClick={onBack}>Back</button>
    </div>
  </div>
}

function Tabs({ tab, onTab }) {
  const T = [['home', 'Home', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'], ['games', 'Games', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'], ['you', 'You', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0z']]
  return <nav className="tabs">{T.map(([k, l, d]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => onTab(k)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"><path d={d} /></svg>{l}</button>)}</nav>
}
const keyFor = id => KEYS[SETS.findIndex(s => s.id === id) % 3]
function Thumb({ s, size = 40, r = 8 }) {
  return <span className="sic" style={{ '--k': keyFor(s.id), width: size, height: size, borderRadius: r }}>{s.medium === 'music' ? <Cov src={coverFor(s.id, LATEST[s.id])} size={size} r={r} /> : <Icon n={s.id} s={Math.round(size / 2)} />}</span>
}

function Home({ player, onPlay, onOpen, onGames }) {
  const done = DONE(), d = today(), daily = dailyRound(d), dd = done[daily.id]
  const st = SETS.map(s => ({ s, ...ratingOf(s.id) }))
  const cont = st.filter(x => x.done > 0 && x.done < x.of)
  const fresh = st.filter(x => x.done === 0 && x.s.medium === 'music').slice(0, 3)
  const finished = st.filter(x => x.done >= x.of)
  const Row = ({ x, tag }) => <button className="srow" style={{ '--k': keyFor(x.s.id) }} onClick={() => onOpen(x.s.id)}>
    <Thumb s={x.s} /><span>{x.s.title}</span><small>{tag || `${x.done}/${x.of}`}</small></button>
  return <div className="app">
    <div className="top"><span className="brand">Fanatic</span><span>{Object.keys(done).filter(k => !k.startsWith('daily')).length} rounds played</span></div>
    <button className="daily" onClick={() => !dd && onPlay({ round: daily, ctx: 'daily' })}>
      <div className="tag">Today · {fmtDay(d)}</div><b>Today's fan test</b>
      <span>{dd ? `You got ${dd.score}/${dd.total}. New one tomorrow.` : 'Five questions, one go. Same for everyone today.'}</span>
    </button>
    {cont.length > 0 && <><h3 className="sec">Continue</h3>{cont.map(x => <Row key={x.s.id} x={x} />)}</>}
    {fresh.length > 0 && <><h3 className="sec">{cont.length ? 'Start another' : 'Pick your fandom'}</h3>{fresh.map(x => <Row key={x.s.id} x={x} />)}</>}
    {finished.length > 0 && <><h3 className="sec">Completed</h3>{finished.map(x => <Row key={x.s.id} x={x} tag={x.score != null ? x.score + ' pts' : 'Done'} />)}</>}
    <button className="btn ghost" onClick={onGames}>All games</button>
    <RequestBox />
  </div>
}

function Games({ onOpen }) {
  const [med, setMed] = useState(LS('fr_medium') || 'music')
  const pickMed = m => { setMed(m); LS('fr_medium', m); log('medium_toggle', { value: m }) }
  return <div className="app">
    <div className="top"><span className="brand">Games</span><span /></div>
    <div className="seg">{[['music', 'Music'], ['film', 'Film']].map(([k, l]) => <button key={k} className={med === k ? 'on' : ''} onClick={() => pickMed(k)}><Icon n={k} s={18} />{l}</button>)}</div>
    <div className="ggrid" key={med}>{SETS.filter(s => s.medium === med).map(s => {
      const r = ratingOf(s.id)
      return <button key={s.id} className="gcard" style={{ '--k': keyFor(s.id) }} onClick={() => onOpen(s.id)}>
        <span className="gimg"><Thumb s={s} size={140} r={0} /></span>
        <b>{s.title}</b><small>{r.done}/{r.of} rounds{r.score != null ? ` · ${r.score} pts` : ''}</small></button>
    })}</div>
  </div>
}

function ArtistPage({ id, player, onBack, onPlay }) {
  const s = SETS.find(x => x.id === id), done = DONE()
  const rs = ROUNDS.filter(r => r.set.id === id), R = ratingOf(id)
  const nx = rs.find(r => !done[r.id])
  const [lb, setLb] = useState(null)
  const myRank = lb && lb.length >= 3 ? lb.findIndex(p => p.me) + 1 : 0
  useEffect(() => { let on = true; sb.rpc('get_leaderboard', { p_set: id, p_player: player?.id || null }).then(({ data, error }) => { if (on) setLb(error ? [] : data || []) }); return () => { on = false } }, [id, player?.id, R.done])
  return <div className="app" style={{ '--key': keyFor(id) }}>
    <div className="top">{onBack ? <button className="link" onClick={onBack}>← Games</button> : <span className="brand">FANATIC</span>}<span>{s.medium}</span></div>
    <div className="ahead"><Thumb s={s} size={96} r={14} /><div><h1 className="hero" style={{ fontSize: 30, margin: 0 }}>{s.title}</h1>
      <small className="sub">{R.done}/{R.of} rounds done</small></div></div>
    <div className="rating"><div><b>{R.score != null ? R.score : '—'}</b><small>your fan score</small></div>
      {myRank > 0 && <div className="rank"><b>#{myRank}</b><small>of {lb.length} fans</small></div>}</div>
    <button className="btn" onClick={() => onPlay({ round: nx || rs[0], ctx: 'subject' })}>{nx ? (R.done ? 'Next round' : 'Play') : 'Play again'}</button>
    <h3 className="sec">Top fans</h3>
    {lb == null ? <p className="sub">Loading…</p> : lb.length < 3 ? <p className="sub">Rankings appear once 3 people have finished a round here.{lb.length ? ` ${lb.length} so far.` : ''}</p> : <>
      {lb.slice(0, 5).map((p, i) => <LbRow key={i} p={p} i={i} />)}
      {myRank > 5 && <><div className="lbgap">···</div><LbRow p={lb[myRank - 1]} i={myRank - 1} /></>}
    </>}
    <h3 className="sec">Rounds</h3>
    {rs.map(r => { const x = done[r.id]; return <button key={r.id} className="rrow" onClick={() => onPlay({ round: r, ctx: 'subject' })}>
      <span>{r.n}. {r.label}</span><small>{x ? (x.total ? `${x.score}/${x.total}` : 'Done') : 'Play'}</small></button> })}
  </div>
}

function LbRow({ p, i }) {
  return <div className={'lbrow' + (p.me ? ' me' : '')}><span className="rk">{i + 1}</span><span className="nm">{p.name}{p.me ? ' (you)' : ''}</span><b>{p.score}</b></div>
}
function You({ player, onOpen }) {
  const done = DONE(), st = SETS.map(s => ({ s, ...ratingOf(s.id) })).filter(x => x.done > 0).sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  const n = Object.keys(done).filter(k => !k.startsWith('daily')).length, days = Object.keys(done).filter(k => k.startsWith('daily')).length
  return <div className="app">
    <div className="top"><span className="brand">You</span><span /></div>
    <div className="ahead"><span className="avatar">{(player?.name || '?')[0]?.toUpperCase()}</span><div><h1 className="hero" style={{ fontSize: 30, margin: 0 }}>{player?.name || 'Guest'}</h1>
      <small className="sub">{n} rounds · {days} daily {days === 1 ? 'test' : 'tests'}</small></div></div>
    <h3 className="sec">Your fan scores</h3>
    {st.length === 0 ? <p className="sub">Finish a round and your scores show up here.</p> : st.map(x => <button key={x.s.id} className="srow" style={{ '--k': keyFor(x.s.id) }} onClick={() => onOpen(x.s.id)}>
      <Thumb s={x.s} /><span>{x.s.title}</span><small>{x.done}/{x.of} rounds</small><b className="pct">{x.score != null ? x.score : '—'}</b></button>)}
  </div>
}

function RequestBox() {
  const [t, setT] = useState(''), [sent, setSent] = useState(false)
  if (sent) return <p className="sub" style={{ marginTop: 22 }}>Noted. Thanks.</p>
  return <div className="req"><p className="sub">Who should we make rounds for next?</p>
    <input type="text" maxLength={200} placeholder="An artist, film, director…" value={t} onChange={e => setT(e.target.value)} />
    <button className="btn ghost" disabled={!t.trim()} onClick={() => { saveRequest(t.trim()); log('request', { len: t.length }); setSent(true) }}>Send</button></div>
}

function RoundRunner({ round, ctx, ch, onExit, onNext }) {
  const { set, steps } = round
  const [i, setI] = useState(0)
  const [st, setSt] = useState({ score: 0, total: 0, checked: [] })
  const [end, setEnd] = useState(false)
  const stRef = useRef(st); stRef.current = st
  const t0 = useRef(0), tR = useRef(Date.now())
  const step = steps[i], k = step.kind
  useEffect(() => { log('round_start', { set_id: set.id, item_id: round.id, ctx, challenge: !!ch }) }, [])
  useEffect(() => { if (end) return; window.__step = step.id; t0.current = Date.now(); log('step_view', { set_id: set.id, item_id: step.id, round: round.id, idx: i }) }, [i, end])
  useEffect(() => { if (!end) return; const s = stRef.current; markDone(round.id, { score: s.score, total: s.total }); log('round_finish', { set_id: set.id, item_id: round.id, score: s.score, total: s.total, ms: Date.now() - tR.current, ctx, challenge: !!ch, vs: ch?.score ?? null }) }, [end])
  const upd = p => setSt(s => ({ ...s, ...p }))
  const next = jumpTo => {
    if (jumpTo) { const j = steps.findIndex(s => s.id === jumpTo); if (j < 0) return setEnd(true); return setI(j) }
    if (i + 1 >= steps.length) setEnd(true); else setI(i + 1)
  }
  const add = (pts, of) => setSt(s => ({ ...s, score: s.score + pts, total: s.total + of }))
  const graded = (c, ms) => { add(c ? 1 : 0, 1); log('answer', { set_id: step._set || set.id, item_id: step.id, correct: c, ms, round: round.id }) }
  const key = set.id === 'daily' ? '#c9f56c' : keyOf(set)
  const [hold, setHold] = useState(false)
  const endMs = useRef(0)
  if (end && !endMs.current) endMs.current = Date.now() - tR.current
  const gradedEnd = end && st.total > 0
  const ty = useRef(null)
  return <div className="app" style={{ '--key': key }} onTouchStart={e => { if (end) ty.current = e.touches[0].clientY }} onTouchEnd={e => { if (end && ty.current != null && ty.current - e.changedTouches[0].clientY > 70) onNext(); ty.current = null }}>
    {end && <div className="flash" />}
    {gradedEnd && st.score === st.total && <Confetti />}
    <div className="stories">{steps.map((_, n) => <i key={n} className={end || n <= i ? 'on' : ''} />)}</div>
    <div className="top"><button className="link" onClick={onExit}>← Home</button><span>{set.title}{round.n ? ` · ${round.n}/${round.of}` : ''}</span></div>
    {ch && !end && i === 0 && <div className="chal">{ch.name} got {ch.score}/{ch.total}. Beat that.</div>}
    {end && !gradedEnd ? <RoundEnd round={round} st={st} ch={ch} ctx={ctx} onNext={onNext} onExit={onExit} /> :
      <div key={step.id} className={end ? 'freeze' : ''} style={{ flex: 1 }} onClick={() => end && setHold(true)}>
        {k === 'question' && <Question setId={step._set || set.id} q={step} onDone={graded} onNext={() => next()} />}
        {k === 'lifeline' && <Lifeline set={set} onDone={(c, ms) => { add(c ? 1 : 0, 1); log('lifeline', { set_id: set.id, correct: c, ms }) }} onNext={() => next()} />}
        {k === 'round' && <Round set={set} onDone={(c, ms, hits) => { add(hits, sizeOf(set.round)); log('round', { set_id: set.id, correct: c, ms, hits }) }} onNext={() => next()} />}
        {k === 'stance' && <Choice step={step} onPick={o => { upd({ stance: o }); log('stance', { set_id: set.id, value: o }); next(step.branch?.[o]) }} />}
        {k === 'free_text' && <FreeText step={step} onSubmit={t => { upd({ line: t }); if (t) { saveLine(set.id, t); log('line', { set_id: set.id, len: t.length, ms: Date.now() - t0.current }) } next() }} />}
        {k === 'chips' && <Chips step={step} onSubmit={v => { upd({ chips: v }); log('chips', { set_id: set.id, value: v }); next() }} />}
        {k === 'feed' && <Feed st={st} onNext={() => next()} />}
        {k === 'checklist' && <Checklist setId={set.id} step={step} onSubmit={v => { upd({ checked: v }); log('checklist', { set_id: set.id, n: v.length, value: v }); next() }} />}
        {gradedEnd && <EndStrip round={round} st={st} ch={ch} ctx={ctx} ms={endMs.current} hold={hold} onHold={() => setHold(true)} onNext={onNext} />}
        {k === 'pick_one' && <PickOne set={set} step={step} st={st} onSubmit={(item, why) => { upd({ pick: item, why }); savePick(set.id, item, why); log('pick', { set_id: set.id, item, ms: Date.now() - t0.current }); next() }} />}
      </div>}
  </div>
}

function Question({ q, setId, onDone, onNext }) {
  const [res, setRes] = useState(null)
  const t0 = useRef(Date.now())
  const finish = c => { if (res) return; const ms = Date.now() - t0.current; setRes({ c }); onDone(c, ms) }
  return <>
    <h2>{q.prompt}</h2>
    {q.format === 'match' ? <Match q={q} res={res} finish={finish} /> :
      q.format === 'cover_blur' ? <BlurCover q={q} setId={setId} res={res} finish={finish} /> :
      q.format === 'order' ? <Order q={q} setId={setId} res={res} finish={finish} /> :
        <Mcq q={q} setId={setId} res={res} finish={finish} />}
    {res && <>
      <div className="expl"><div className="verdict" style={{ color: res.c ? 'var(--ok)' : 'var(--bad)' }}>{res.c ? 'Correct' : 'Not quite'}</div>{q.explanation}</div>
      <button className="btn" onClick={onNext}>Next</button>
    </>}
  </>
}
function Pixel({ src, open }) {
  const cv = useRef(null), im = useRef(null), [ok, setOk] = useState(false), [bad, setBad] = useState(false)
  const draw = (n, mix = .55) => {
    const c = cv.current, i = im.current; if (!c || !i) return
    const S = 300; c.width = S; c.height = S
    const t = document.createElement('canvas'); t.width = n; t.height = n
    const g = t.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(i, 0, 0, n, n)
    const x = c.getContext('2d')
    x.imageSmoothingEnabled = true; x.drawImage(t, 0, 0, S, S)
    x.globalAlpha = mix; x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, S, S); x.globalAlpha = 1
  }
  useEffect(() => { const i = new Image(); i.onload = () => { im.current = i; setOk(true) }; i.onerror = () => setBad(true); i.src = src }, [src])
  useEffect(() => {
    if (!ok) return
    if (!open) { draw(32); return }
    const steps = [56, 90, 150, 300]; let k = 0
    const iv = setInterval(() => { draw(steps[k++]); if (k >= steps.length) clearInterval(iv) }, 110)
    return () => clearInterval(iv)
  }, [ok, open])
  if (bad) return null
  return <canvas ref={cv} className="pxl" />
}
function BlurCover({ q, setId, res, finish }) {
  const opts = useMemo(() => shuffle(q.options, hash(q.id)), [q])
  const [pick, setPick] = useState(null)
  return <>
    <div className="blurcov"><Pixel src={coverFor(setId, q.answer)} open={!!res} /></div>
    <>{opts.map(o => {
      let cls = 'opt'
      if (res) cls += o === q.answer ? ' ok' : o === pick ? ' bad' : ' dim'
      return <button key={o} className={cls} onClick={() => { if (res) return; setPick(o); finish(o === q.answer) }}>{o}</button>
    })}</>
  </>
}
function Mcq({ q, setId, res, finish }) {
  const opts = useMemo(() => q.format === 'higher_lower' ? q.options : shuffle(q.options, hash(q.id)), [q])
  const [pick, setPick] = useState(null)
  if (opts.every(o => coverFor(setId, o))) return <div className="cq">{opts.map(o => {
    let cls = 'cqtile'
    if (res) cls += o === q.answer ? ' ok' : o === pick ? ' bad' : ' dim'
    return <button key={o} className={cls} onClick={() => { if (res) return; setPick(o); finish(o === q.answer) }}><span className="img"><Cov src={coverFor(setId, o)} size={300} r={0} /></span><small>{o}</small></button>
  })}</div>
  return opts.map(o => {
    let cls = 'opt'
    if (res) cls += o === q.answer ? ' ok' : o === pick ? ' bad' : ' dim'
    const c = coverFor(setId, o)
    return <button key={o} className={cls + (c ? ' withcov' : '')} onClick={() => { if (res) return; setPick(o); finish(o === q.answer) }}><Cov src={c} />{o}</button>
  })
}
function Match({ q, res, finish }) {
  const left = q.pairs.map(p => p[0])
  const right = useMemo(() => shuffle(q.pairs.map(p => p[1]), hash(q.id)), [q])
  const [sel, setSel] = useState(null)
  const [m, setM] = useState({})
  const used = Object.values(m)
  const tap = (side, v) => {
    if (res) return
    if (side === 'l') { if (m[v]) { const n = { ...m }; delete n[v]; setM(n) } setSel(v) }
    else if (sel && !used.includes(v)) { setM({ ...m, [sel]: v }); setSel(null) }
  }
  const full = Object.keys(m).length === left.length
  const idx = l => left.indexOf(l)
  return <>
    <div className="row2 mcol">
      <div>{left.map(l => <button key={l} className={'opt ' + (m[l] ? 'p' + idx(l) : l === sel ? 'sel' : '') + (res ? (q.pairs.find(p => p[0] === l)[1] === m[l] ? ' ok' : ' bad') : '')} onClick={() => tap('l', l)}>{l}</button>)}</div>
      <div>{right.map(r => { const who = Object.keys(m).find(k => m[k] === r); return <button key={r} className={'opt ' + (who ? 'p' + idx(who) : '')} onClick={() => tap('r', r)}>{r}</button> })}</div>
    </div>
    {!res && <button className="btn" disabled={!full} onClick={() => finish(q.pairs.every(p => m[p[0]] === p[1]))}>Check</button>}
  </>
}
function Order({ q, setId, res, finish }) {
  const items = useMemo(() => shuffle(q.items, hash(q.id)), [q])
  const [seq, setSeq] = useState([])
  if (items.every(it => coverFor(setId, it))) return <>
    <p style={{ fontSize: 14 }}>Tap in order, first to last.</p>
    <div className="cq">{items.map(it => {
      const n = seq.indexOf(it)
      let cls = 'cqtile' + (n >= 0 ? ' sel' : '')
      if (res) cls += seq[q.answer.indexOf(it)] === it ? ' ok' : ' bad'
      return <button key={it} className={cls} onClick={() => !res && setSeq(n >= 0 ? seq.filter(x => x !== it) : [...seq, it])}>
        <span className="img"><Cov src={coverFor(setId, it)} size={300} r={0} />{n >= 0 && <b className="badge">{n + 1}</b>}</span><small>{it}</small></button>
    })}</div>
    {res && <p style={{ fontSize: 13 }}>Right order: {q.answer.join(' → ')}</p>}
    {!res && <button className="btn" disabled={seq.length !== items.length} onClick={() => finish(seq.every((x, i) => x === q.answer[i]))}>Check</button>}
  </>
  return <>
    <p style={{ fontSize: 14 }}>Tap in order, first to last.</p>
    {items.map(it => { const n = seq.indexOf(it); return <button key={it} className={'opt ' + (n >= 0 ? 'sel' : '') + (res ? (seq[q.answer.indexOf(it)] === it ? ' ok' : ' bad') : '')} onClick={() => !res && setSeq(n >= 0 ? seq.filter(x => x !== it) : [...seq, it])}>{n >= 0 ? <b style={{ marginRight: 8 }}>{n + 1}</b> : null}<Cov src={coverFor(setId, it)} size={36} />{it}</button> })}
    {res && <p style={{ fontSize: 13 }}>Right order: {q.answer.join(' → ')}</p>}
    {!res && <button className="btn" disabled={seq.length !== items.length} onClick={() => finish(seq.every((x, i) => x === q.answer[i]))}>Check</button>}
  </>
}

function Lifeline({ set, onDone, onNext }) {
  const L = set.lifeline
  const word = L.word.toUpperCase().replace(/[^A-Z]/g, '')
  const [g, setG] = useState([])
  const [hint, setHint] = useState(false)
  const t0 = useRef(Date.now())
  const miss = g.filter(c => !word.includes(c)).length
  const won = [...word].every(c => g.includes(c))
  const [gave, setGave] = useState(false)
  const lost = miss >= 6 || gave
  const end = won || lost
  const rep = useRef(false)
  useEffect(() => { if (end && !rep.current) { rep.current = true; onDone(won, Date.now() - t0.current) } }, [end])
  return <>
    <div className="top" style={{ marginBottom: 4 }}>Bonus · guess the word</div>
    <h2>{L.clue}</h2>
    <div className="word">{[...word].map((c, i) => <span key={i}>{g.includes(c) || lost ? c : ''}</span>)}</div>
    <div className="lives">{'●'.repeat(6 - miss)}{'○'.repeat(miss)}</div>
    {!end && <div style={{ textAlign: 'center' }}>{hint ? <p style={{ fontSize: 14 }}>Hint: {L.hint}</p> : <button className="link" onClick={() => setHint(true)}>Need a hint?</button>}</div>}
    {!end && <div className="letters">{'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(c => <button key={c} disabled={g.includes(c)} onClick={() => setG([...g, c])}>{c}</button>)}</div>}
    {end && <><div className="expl"><div className="verdict" style={{ color: won ? 'var(--ok)' : 'var(--bad)' }}>{won ? 'Got it' : 'The word was ' + word}</div></div><button className="btn" onClick={onNext}>Next</button></>}
    {!end && <button className="link" onClick={() => setGave(true)}>Skip</button>}
  </>
}

function Round({ set, onDone, onNext }) {
  const R = set.round
  // One-shot rule: pick the N that belong, submit once, see the full reveal. No retries.
  const groups = R.kind === 'group' ? Object.entries(R.groups) : [['Yes', R.targets]]
  const [name, targets] = groups[0]
  const size = targets.length
  const prompt = R.kind === 'group' ? `${R.prompt} Pick the ${size} that go with “${name}”.` : R.prompt
  const tiles = useMemo(() => shuffle([...groups.flatMap(g => g[1]), ...(R.others || [])], hash(set.id)), [set])
  const [sel, setSel] = useState([])
  const [done, setDone] = useState(false)
  const t0 = useRef(Date.now())
  const hits = sel.filter(t => targets.includes(t)).length
  const submit = () => { setDone(true); onDone(hits === size, Date.now() - t0.current, hits) }
  const cls = t => {
    if (!done) return sel.includes(t) ? 'on' : ''
    if (sel.includes(t)) return targets.includes(t) ? 'found' : 'bad'
    return targets.includes(t) ? 'missed' : 'dim'
  }
  return <>
    <div className="top" style={{ marginBottom: 4 }}>Bonus · find them</div>
    <h2>{prompt}</h2>
    <div className={'grid' + (R.kind === 'group' ? '' : ' g4')}>
      {tiles.map(t => <button key={t} className={'tile ' + cls(t)} onClick={() => { if (done) return; setSel(sel.includes(t) ? sel.filter(x => x !== t) : sel.length < size ? [...sel, t] : sel) }}>{t}</button>)}
    </div>
    {!done && <button className="btn" disabled={sel.length !== size} onClick={submit}>Submit {sel.length}/{size}</button>}
    {done && <><div className="expl"><div className="verdict" style={{ color: hits === size ? 'var(--ok)' : 'var(--bad)' }}>{hits}/{size} right</div>{hits < size ? `Green outline = the ones you missed. Coral = wrong picks.` : 'Clean sweep.'}</div><button className="btn" onClick={onNext}>Next</button></>}
    {!done && <button className="link" onClick={() => { onDone(false, 0, 0); onNext() }}>Skip</button>}
  </>
}

function Choice({ step, onPick }) { return <><h2>{step.prompt}</h2>{step.options.map(o => <button key={o} className="opt" onClick={() => onPick(o)}>{o}</button>)}</> }
function FreeText({ step, onSubmit }) {
  const [t, setT] = useState('')
  const max = step.max_chars || 140
  return <><h2>{step.prompt}</h2>
    <textarea rows={4} maxLength={max} placeholder={step.placeholder || 'One line…'} value={t} onChange={e => setT(e.target.value)} />
    <p style={{ fontSize: 12, textAlign: 'right' }}>{t.length}/{max}</p>
    <button className="btn" disabled={!t.trim()} onClick={() => onSubmit(t.trim())}>Continue</button>
    <button className="link" onClick={() => onSubmit('')}>Skip</button></>
}
function Chips({ step, onSubmit }) {
  const [v, setV] = useState([])
  return <><h2>{step.prompt}</h2><div className="chips">{step.options.map(o => <button key={o} className={'chip ' + (v.includes(o) ? 'on' : '')} onClick={() => setV(v.includes(o) ? v.filter(x => x !== o) : [...v, o])}>{o}</button>)}</div>
    <button className="btn" onClick={() => onSubmit(v)}>Continue</button></>
}
function Feed({ st, onNext }) {
  const mine = st.line ? [{ stance: st.stance, text: st.line, me: true }] : []
  const all = [...mine, ...SEEDS]
  return <><h2>What others said</h2>
    {all.map((l, i) => <div key={i} className="lineitem"><small>{l.me ? 'You' : l.who || 'A friend'} · {l.stance}</small>{l.text}</div>)}
    <button className="btn" onClick={onNext}>Continue</button></>
}
function Checklist({ step, setId, onSubmit }) {
  const [v, setV] = useState([])
  const t = x => setV(v.includes(x) ? v.filter(y => y !== x) : [...v, x])
  return <><h2>{step.prompt}</h2>
    {Object.entries(step.groups).map(([g, items]) => <div key={g}><p style={{ margin: '4px 0 8px', fontSize: 13 }}>{g}</p>
      {items.some(x => coverFor(setId, x)) ? <div className="covgrid">{items.map(x => <button key={x} className={'covtile ' + (v.includes(x) ? 'on' : '')} onClick={() => t(x)}><span className="img">{coverFor(setId, x) ? <Cov src={coverFor(setId, x)} size={110} r={4} /> : null}</span><small>{x}</small></button>)}</div>
        : <div className="chips">{items.map(x => <button key={x} className={'chip ' + (v.includes(x) ? 'on' : '')} onClick={() => t(x)}>{x}</button>)}</div>}</div>)}
    <button className="btn" onClick={() => onSubmit(v)}>Continue</button></>
}
function PickOne({ set, step, st, onSubmit }) {
  const all = Object.values(set.screens.find(s => s.kind === 'checklist').groups).flat()
  const pool = st.checked.length ? st.checked : all
  const [pick, setPick] = useState(null)
  const [why, setWhy] = useState('')
  return <><h2>{step.prompt}</h2>
    {pool.some(x => coverFor(set.id, x)) ? <div className="covgrid">{pool.map(x => <button key={x} className={'covtile ' + (pick === x ? 'on' : '')} onClick={() => setPick(x)}><span className="img">{coverFor(set.id, x) ? <Cov src={coverFor(set.id, x)} size={110} r={4} /> : null}</span><small>{x}</small></button>)}</div>
      : <div className="chips">{pool.map(x => <button key={x} className={'chip ' + (pick === x ? 'on' : '')} onClick={() => setPick(x)}>{x}</button>)}</div>}
    {pick && <><p style={{ fontSize: 14 }}>{step.then?.prompt || 'Why that one?'}</p><textarea rows={3} maxLength={step.then?.max_chars || 140} value={why} onChange={e => setWhy(e.target.value)} placeholder="One line…" /></>}
    <button className="btn" disabled={!pick} onClick={() => onSubmit(pick, why.trim())}>Continue</button></>
}


const shareText = (round, st) => {
  const p = getPlayer(), set = round.set
  const link = `${location.origin}${location.pathname}#/c/${round.id}/${st.score}/${st.total}/${encodeURIComponent(p?.name || '')}`
  return st.total > 0 ? `${set.title}${round.daily ? '' : ' · ' + round.label}: ${st.score}/${st.total}. Beat me → ${link}` : `My ${set.title} take → ${link}`
}
async function doShare(node, round, st, onCopied) {
  log('share_tap', { set_id: round.set.id, item_id: round.id })
  const text = shareText(round, st)
  try {
    let file
    try { const url = await toPng(node, { pixelRatio: 2, backgroundColor: '#1c1c1c' }); file = new File([await (await fetch(url)).blob()], round.id + '.png', { type: 'image/png' }) } catch { }
    if (file && navigator.canShare?.({ files: [file], text })) { await navigator.share({ files: [file], text }); log('share_done', { item_id: round.id, via: 'image' }) }
    else if (navigator.share) { await navigator.share({ text }); log('share_done', { item_id: round.id, via: 'text' }) }
    else { await navigator.clipboard.writeText(text); onCopied?.(); log('share_done', { item_id: round.id, via: 'copy' }) }
  } catch { }
}
const vsLine = (st, ch) => !ch ? null : st.score > ch.score ? `You beat ${ch.name}` : st.score === ch.score ? `Tied with ${ch.name}` : `${ch.name} wins this one`
function ScoreCard({ round, st, ch, cardRef, hidden }) {
  const p = getPlayer(), v = vsLine(st, ch)
  return <div ref={cardRef} className={'share' + (hidden ? ' offscreen' : '')}>
    <div className="sm">{round.set.title}{round.daily ? '' : ' · ' + round.label}</div>
    <div><div className="big">{hidden ? st.score : <CountUp to={st.score} />}<span>/{st.total}</span></div>{v && <div className="q" style={{ marginTop: 14 }}>{v}</div>}</div>
    <div className="brand">{p?.name} · Can you beat it?</div>
  </div>
}
function Confetti() {
  const ref = useRef(null), [on, setOn] = useState(true)
  useEffect(() => {
    const c = ref.current, x = c.getContext('2d'), W = c.width = innerWidth * 2, H = c.height = innerHeight * 2
    const cols = ['#968ef1', '#eb7d81', '#c9f56c', '#ffffff', '#89b6ed']
    const ps = Array.from({ length: 140 }, () => ({ x: W / 2 + (Math.random() - .5) * W * .3, y: H * .55, vx: (Math.random() - .5) * 34, vy: -Math.random() * 46 - 18, s: 10 + Math.random() * 14, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[Math.random() * cols.length | 0] }))
    let raf, t0 = performance.now()
    const f = t => { x.clearRect(0, 0, W, H); ps.forEach(p => { p.vy += 1.5; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore() }); if (t - t0 < 1700) raf = requestAnimationFrame(f); else setOn(false) }
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf)
  }, [])
  return on ? <canvas ref={ref} className="confetti" /> : null
}
function EndStrip({ round, st, ch, ctx, ms, hold, onHold, onNext }) {
  const cardRef = useRef(null), [copied, setCopied] = useState(false)
  const auto = ctx !== 'daily' && !ch && !hold
  const AUTO = 2800
  const [left, setLeft] = useState(AUTO)
  useEffect(() => { if (!auto) return; const t0 = Date.now() - (AUTO - left); const iv = setInterval(() => { const l = AUTO - (Date.now() - t0); if (l <= 0) { clearInterval(iv); log('auto_advance', { item_id: round.id }); onNext() } else setLeft(l) }, 50); return () => clearInterval(iv) }, [auto])
  const perfect = st.score === st.total, v = vsLine(st, ch)
  const chip = v || (perfect ? 'Perfect' : null)
  const time = `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
  return <div className="strip" onClick={e => e.stopPropagation()}>
    <ScoreCard round={round} st={st} ch={ch} cardRef={cardRef} hidden />
    <div className="strip-row">
      <div className="strip-score"><CountUp to={st.score} ms={700} /><span>/{st.total}</span></div>
      <div className="chips2"><span>⏱ {time}</span>{chip && <span className="hi">{chip}</span>}</div>
    </div>
    <div className="row2">
      <button className="btn ghost" onClick={() => { onHold(); doShare(cardRef.current, round, st, () => setCopied(true)) }}>{copied ? 'Copied' : 'Share'}</button>
      <button className="btn nextbtn" onClick={onNext}>{auto && <i style={{ width: (1 - left / AUTO) * 100 + '%' }} />}<b>Next ↑</b></button>
    </div>
    {auto ? <p className="hint" onClick={onHold}>Tap the round to stay and read</p> : null}
  </div>
}

function RoundEnd({ round, st, ch, ctx, onNext, onExit }) {
  const { set } = round
  const ref = useRef(null), ty = useRef(null)
  const [copied, setCopied] = useState(false), [fb, setFb] = useState(null)
  const nDone = Object.keys(DONE()).length
  const p = getPlayer()
  const graded = st.total > 0
  const link = `${location.origin}${location.pathname}#/c/${round.id}/${st.score}/${st.total}/${encodeURIComponent(p?.name || '')}`
  const text = graded ? `${set.title}${round.daily ? '' : ' · ' + round.label}: ${st.score}/${st.total}. Beat me → ${link}` : `My ${set.title} take → ${link}`
  const share = async () => {
    log('share_tap', { set_id: set.id, item_id: round.id })
    try {
      let file
      try { const url = await toPng(ref.current, { pixelRatio: 2, backgroundColor: '#1c1c1c' }); file = new File([await (await fetch(url)).blob()], round.id + '.png', { type: 'image/png' }) } catch { }
      if (file && navigator.canShare?.({ files: [file], text })) { await navigator.share({ files: [file], text }); log('share_done', { item_id: round.id, via: 'image' }) }
      else if (navigator.share) { await navigator.share({ text }); log('share_done', { item_id: round.id, via: 'text' }) }
      else { await navigator.clipboard.writeText(text); setCopied(true); log('share_done', { item_id: round.id, via: 'copy' }) }
    } catch { }
  }
  const verdict = !ch || !graded ? null : st.score > ch.score ? `You beat ${ch.name}` : st.score === ch.score ? `Tied with ${ch.name}` : `${ch.name} wins this one`
  return <div style={{ flex: 1 }} onTouchStart={e => ty.current = e.touches[0].clientY} onTouchEnd={e => { if (ty.current != null && ty.current - e.changedTouches[0].clientY > 70) onNext(); ty.current = null }}>
    <div ref={ref} className="share">
      <div className="sm">{set.title}{round.daily ? '' : ' · ' + round.label}</div>
      {graded ? <div>
        <div className="big"><CountUp to={st.score} /><span>/{st.total}</span></div>
        {verdict && <div className="q" style={{ marginTop: 14 }}>{verdict}</div>}
      </div> : set.id === 'digger' ? <div>
        <div className="sm" style={{ marginBottom: 8 }}>{st.stance || 'Haven’t seen it'}</div>
        <div className="q">{st.line ? '“' + st.line + '”' : 'Haven’t watched it yet.'}</div>
      </div> : <div>
        <div className="sm">On repeat</div>
        <div className="q" style={{ marginTop: 8 }}>{st.pick || '—'}</div>
        {st.why && <div style={{ marginTop: 8, fontSize: 16 }}>“{st.why}”</div>}
        {st.checked?.length ? <div className="sm" style={{ marginTop: 14 }}>{st.checked.length} things heard</div> : null}
      </div>}
      <div className="brand">{p?.name} · {graded ? 'Can you beat it?' : 'What’s yours?'}</div>
    </div>
    <button className="btn" onClick={share}>{copied ? 'Link copied' : 'Share'}</button>
    <div style={{ height: 10 }} />
    <button className="btn ghost" onClick={onNext}>Next round ↑</button>
    <p className="sub" style={{ textAlign: 'center', marginTop: 8 }}>or swipe up</p>
    {nDone % 3 === 0 && <>
      {fb === null ? <><p style={{ textAlign: 'center', fontSize: 14, margin: '18px 0 8px' }}>Enjoying it?</p>
        <div className="row2">{[['yes', '👍 Yes'], ['meh', '😐 Meh']].map(([k, l]) => <button key={k} className="btn ghost" onClick={() => { setFb(k); log('rating', { set_id: set.id, item_id: round.id, value: k }) }}>{l}</button>)}</div></>
        : <p style={{ textAlign: 'center', fontSize: 14, marginTop: 18 }}>Thanks.</p>}
      <RequestBox />
    </>}
  </div>
}

function Results() {
  const [pass, setPass] = useState(LS('fz_pass') || '')
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const load = async () => {
    const { data, error } = await sb.rpc('get_results', { p: pass })
    if (error) { setErr('Wrong passphrase or no access'); return }
    LS('fz_pass', pass); setD(data)
  }
  if (!d) return <div className="app"><h1>Results</h1><input type="text" value={pass} onChange={e => setPass(e.target.value)} placeholder="Passphrase" /><button className="btn" onClick={load}>Open</button><p style={{ marginTop: 10 }}>{err}</p></div>
  const ev = d.events, byP = {}
  d.players.forEach(p => byP[p.id] = p)
  const stat = SETS.map(s => {
    const e = ev.filter(x => x.set_id === s.id)
    const started = new Set(e.filter(x => x.kind === 'set_start').map(x => x.player_id))
    const fin = e.filter(x => x.kind === 'set_finish')
    const finP = new Set(fin.map(x => x.player_id))
    const avgScore = fin.length ? (fin.reduce((a, x) => a + (x.payload.score || 0), 0) / fin.length).toFixed(1) : '–'
    const ans = e.filter(x => x.kind === 'answer')
    const avgMs = ans.length ? Math.round(ans.reduce((a, x) => a + (x.ms || 0), 0) / ans.length / 1000) : '–'
    const shares = e.filter(x => x.kind === 'share_tap').length
    const rate = e.filter(x => x.kind === 'rating')
    const yes = rate.filter(x => x.payload.value === 'yes').length
    const lastSeen = {}
    e.filter(x => x.kind === 'step_view').forEach(x => { lastSeen[x.player_id] = x.item_id })
    const quits = Object.entries(lastSeen).filter(([p]) => started.has(p) && !finP.has(p)).map(([, i]) => i)
    const qc = {}; quits.forEach(i => qc[i] = (qc[i] || 0) + 1)
    const worst = Object.entries(qc).sort((a, b) => b[1] - a[1])[0]
    return { s, started: started.size, fin: finP.size, avgScore, avgMs, shares, rate: rate.length ? `${yes}/${rate.length}` : '–', worst: worst ? `${worst[0]} (${worst[1]})` : '–' }
  })
  const days = {}; ev.filter(x => x.kind === 'visit').forEach(x => { (days[x.player_id] ||= new Set()).add(x.payload.day) })
  const returning = Object.values(days).filter(s => s.size > 1).length
  const hard = {}; ev.filter(x => x.kind === 'answer').forEach(x => { const h = hard[x.item_id] ||= { n: 0, c: 0 }; h.n++; if (x.correct) h.c++ })
  const hardest = Object.entries(hard).filter(([, h]) => h.n >= 3).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n).slice(0, 8)
  const bySeg = {}; d.players.forEach(p => bySeg[p.segment || '?'] = (bySeg[p.segment || '?'] || 0) + 1)
  return <div className="app" style={{ maxWidth: 560 }}>
    <h1>Results</h1>
    <p>{d.players.length} players ({Object.entries(bySeg).map(([k, v]) => k + ' ' + v).join(', ')}) · {returning} came back on another day · {d.lines.length} lines · {d.picks.length} picks</p>
    <table className="tbl"><thead><tr><th>Set</th><th>Start</th><th>Done</th><th>Avg</th><th>s/q</th><th>Share</th><th>Fun</th></tr></thead>
      <tbody>{stat.map(r => <tr key={r.s.id}><td>{r.s.title}</td><td>{r.started}</td><td>{r.fin}</td><td>{r.avgScore}</td><td>{r.avgMs}</td><td>{r.shares}</td><td>{r.rate}</td></tr>)}</tbody></table>
    <h2>Where people quit</h2>
    <table className="tbl"><tbody>{stat.map(r => <tr key={r.s.id}><td>{r.s.title}</td><td>{r.worst}</td></tr>)}</tbody></table>
    <h2>Hardest questions</h2>
    <table className="tbl"><tbody>{hardest.map(([id, h]) => <tr key={id}><td>{id}</td><td>{Math.round(h.c / h.n * 100)}% of {h.n}</td></tr>)}</tbody></table>
    <h2>Rounds</h2>
    <p style={{ fontSize: 13 }}>Players by version: {(() => { const v = {}; ev.filter(x => x.kind === 'visit').forEach(x => { (v[x.payload.v || 'sets'] ||= new Set()).add(x.player_id) }); return Object.entries(v).map(([k, s]) => k + ' ' + s.size).join(' · ') })()}</p>
    <table className="tbl"><thead><tr><th>Round</th><th>Start</th><th>Done</th><th>Avg</th><th>Share</th><th>Chal.</th></tr></thead>
      <tbody>{(() => { const ids = [...new Set(ev.filter(x => x.kind === 'round_start').map(x => x.item_id))].sort(); return ids.map(id => { const s = ev.filter(x => x.item_id === id); const st = new Set(s.filter(x => x.kind === 'round_start').map(x => x.player_id)).size; const f = s.filter(x => x.kind === 'round_finish'); const avg = f.length ? (f.reduce((a, x) => a + (x.payload.score || 0), 0) / f.length).toFixed(1) + '/' + (f[0].payload.total || 0) : '–'; return <tr key={id}><td>{id}</td><td>{st}</td><td>{f.length}</td><td>{avg}</td><td>{s.filter(x => x.kind === 'share_tap').length}</td><td>{s.filter(x => x.kind === 'round_start' && x.payload.challenge).length}</td></tr> }) })()}</tbody></table>
    <h2>Requests</h2>
    {(d.requests || []).map(l => <div className="lineitem" key={'r' + l.id}><small>{byP[l.player_id]?.name}</small>{l.body}</div>)}
    <h2>Lines and picks</h2>
    {d.lines.map(l => <div className="lineitem" key={'l' + l.id}><small>{byP[l.player_id]?.name} · {l.set_id}</small>{l.body}</div>)}
    {d.picks.map(l => <div className="lineitem" key={'p' + l.id}><small>{byP[l.player_id]?.name} · {l.set_id}</small><b>{l.item}</b>{l.why ? ' — ' + l.why : ''}</div>)}
    <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(JSON.stringify(d))}>Copy raw JSON</button>
  </div>
}
