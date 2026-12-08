import { useEffect, useMemo, useRef, useState } from 'react'
import { toPng } from 'html-to-image'
import SETS from './data/sets.json'
import SEEDS from './data/seed_lines.json'
import COVERS from './data/covers.json'
import { sb, LS, uuid, log, saveLine, savePick, setPlayer, getPlayer, shuffle, hash } from './lib'

const ARTIST = { four_tet: 'Four Tet', bonobo: 'Bonobo', rufus_du_sol: 'RÜFÜS DU SOL', tame_impala: 'Tame Impala', fred_again: 'Fred again..' }
const coverFor = (setId, title) => COVERS[(ARTIST[setId] || '') + '|' + title]
function Cov({ src, size = 44, r = 6 }) {
  const [bad, setBad] = useState(false)
  if (!src || bad) return null
  return <img className="cov" src={src} alt="" loading="lazy" width={size} height={size} style={{ borderRadius: r }} onError={() => setBad(true)} />
}
const KEYS = ['#968ef1', '#eb7d81', '#c9f56c']
const keyOf = s => KEYS[SETS.findIndex(x => x.id === s.id) % 3]
function CountUp({ to, ms = 1400 }) {
  const [v, setV] = useState(0)
  useEffect(() => { let r, t0; const f = t => { t0 ??= t; const p = Math.min((t - t0) / ms, 1); setV(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) r = requestAnimationFrame(f) }; r = requestAnimationFrame(f); return () => cancelAnimationFrame(r) }, [to])
  return v
}
const doneSets = () => LS('fz_done') || {}

export default function App() {
  const [route, setRoute] = useState(location.hash)
  const [player, setP] = useState(getPlayer())
  const [active, setActive] = useState(null)
  const [, bump] = useState(0)
  useEffect(() => { const h = () => setRoute(location.hash); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h) }, [])
  useEffect(() => {
    if (!player) return
    log('visit', { day: new Date().toISOString().slice(0, 10) })
    const v = () => { if (document.visibilityState === 'hidden') log('leave', { set_id: active?.id || null, step: window.__step || null }) }
    document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v)
  }, [player, active])
  if (route.startsWith('#/results')) return <Results />
  if (!player) return <Welcome onDone={p => { setPlayer(p); setP(p) }} />
  if (active) return <Runner set={active} onExit={() => { setActive(null); bump(x => x + 1) }} />
  return <Home player={player} onPick={s => setActive(s)} />
}

function Welcome({ onDone }) {
  const [name, setName] = useState('')
  const [seg, setSeg] = useState('')
  return <div className="app">
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div className="top" style={{ marginBottom: 6 }}>Early test · takes 3–5 min per set</div>
      <h1 className="hero">How well do you know your favourites?</h1>
      <p>Ten short sets on film and music. Play any you like, in any order. Your answers help us learn what is fun to play.</p>
      <input type="text" placeholder="Your first name" value={name} onChange={e => setName(e.target.value)} maxLength={40} />
      <p style={{ marginBottom: 8, fontSize: 14 }}>How deep are you into film and music?</p>
      <div className="chips">
        {[['casual', 'Casual'], ['fan', 'Proper fan'], ['diehard', 'Diehard']].map(([k, l]) => <button key={k} className={'chip ' + (seg === k ? 'on' : '')} onClick={() => setSeg(k)}>{l}</button>)}
      </div>
      <button className="btn" disabled={!name.trim() || !seg} onClick={() => onDone({ id: uuid(), name: name.trim(), segment: seg })}>Let's go</button>
    </div>
  </div>
}

function Home({ player, onPick }) {
  const done = doneSets()
  const n = Object.keys(done).length
  return <div className="app">
    <div className="top"><span>Hi {player.name}</span><span>{n}/{SETS.length} played</span></div>
    <h1 className="hero sm">Pick a set</h1>
    <p>Any order. Quit whenever, nothing is lost.</p>
    {SETS.map((s, i) => <button key={s.id} className="set" style={{ background: KEYS[i % 3], animationDelay: i * 70 + 'ms' }} onClick={() => onPick(s)}>
      <div className="tag">{s.medium}</div><b>{s.title}</b>
      {done[s.id] && <span className="done">{done[s.id].score != null && done[s.id].total ? `${done[s.id].score}/${done[s.id].total}` : 'Played'}</span>}
    </button>)}
    <p style={{ fontSize: 13, marginTop: 14 }}>Come back tomorrow, we add more.</p>
  </div>
}

function buildSteps(set) {
  const qs = set.screens.filter(s => s.kind === 'question')
  const rest = set.screens.filter(s => s.kind !== 'question')
  if (set.id === 'digger') return set.screens.filter(s => s.kind !== 'feed' || SEEDS.length)
  const steps = [...qs, { kind: 'lifeline', id: set.id + '_life' }]
  if (set.round) steps.push({ kind: 'round', id: set.id + '_round' })
  steps.push(...rest)
  if (!rest.some(s => s.kind === 'card')) steps.push({ kind: 'card', id: set.id + '_card' })
  return steps
}

function Runner({ set, onExit }) {
  const steps = useMemo(() => buildSteps(set), [set])
  const [i, setI] = useState(0)
  const [st, setSt] = useState({ score: 0, total: 0, checked: [] })
  const step = steps[i]
  const t0 = useRef(0)
  useEffect(() => { log('set_start', { set_id: set.id }) }, [])
  useEffect(() => { window.__step = step.id; t0.current = Date.now(); log('step_view', { set_id: set.id, item_id: step.id, idx: i }) }, [i])
  const upd = p => setSt(s => ({ ...s, ...p }))
  const next = (jumpTo) => {
    let n = i + 1
    if (jumpTo) { const j = steps.findIndex(s => s.id === jumpTo); if (j >= 0) n = j }
    setI(Math.min(n, steps.length - 1))
  }
  const graded = (correct, ms) => { setSt(s => ({ ...s, score: s.score + (correct ? 1 : 0), total: s.total + 1 })); log('answer', { set_id: set.id, item_id: step.id, correct, ms }) }
  const finishRef = useRef(false)
  useEffect(() => {
    if (step.kind === 'card' && !finishRef.current) {
      finishRef.current = true
      const d = doneSets(); d[set.id] = { score: st.score, total: st.total }; LS('fz_done', d)
      log('set_finish', { set_id: set.id, score: st.score, total: st.total })
    }
  }, [step.kind])
  const pct = Math.round(i / (steps.length - 1) * 100)
  const k = step.kind
  return <div className="app" style={{ '--key': keyOf(set) }}>
    <div className="stories">{steps.map((_, n) => <i key={n} className={n <= i ? 'on' : ''} />)}</div>
    <div className="top"><button className="link" style={{ textDecoration: 'none' }} onClick={onExit}>← Sets</button><span>{set.title}</span></div>
    <div key={step.id} style={{ flex: 1 }}>
      {k === 'question' && <Question setId={set.id} q={step} onDone={(c, ms) => { graded(c, ms) }} onNext={() => next()} />}
      {k === 'lifeline' && <Lifeline set={set} onDone={(c, ms) => { log('lifeline', { set_id: set.id, correct: c, ms }) }} onNext={() => next()} />}
      {k === 'round' && <Round set={set} onDone={(c, ms) => log('round', { set_id: set.id, correct: c, ms })} onNext={() => next()} />}
      {k === 'stance' && <Choice step={step} onPick={o => { upd({ stance: o }); log('stance', { set_id: set.id, value: o }); next(step.branch?.[o]) }} />}
      {k === 'free_text' && <FreeText step={step} onSubmit={t => { upd({ line: t }); if (t) { saveLine(set.id, t); log('line', { set_id: set.id, len: t.length, ms: Date.now() - t0.current }) } next() }} />}
      {k === 'chips' && <Chips step={step} onSubmit={v => { upd({ chips: v }); log('chips', { set_id: set.id, value: v }); next() }} />}
      {k === 'feed' && <Feed st={st} onNext={() => next()} />}
      {k === 'checklist' && <Checklist setId={set.id} step={step} onSubmit={v => { upd({ checked: v }); log('checklist', { set_id: set.id, n: v.length, value: v }); next() }} />}
      {k === 'pick_one' && <PickOne set={set} step={step} st={st} onSubmit={(item, why) => { upd({ pick: item, why }); savePick(set.id, item, why); log('pick', { set_id: set.id, item, ms: Date.now() - t0.current }); next() }} />}
      {k === 'card' && <Card set={set} st={st} onExit={onExit} />}
    </div>
  </div>
}

function Question({ q, setId, onDone, onNext }) {
  const [res, setRes] = useState(null)
  const t0 = useRef(Date.now())
  const finish = c => { if (res) return; const ms = Date.now() - t0.current; setRes({ c }); onDone(c, ms) }
  return <>
    <h2>{q.prompt}</h2>
    {q.format === 'match' ? <Match q={q} res={res} finish={finish} /> :
      q.format === 'order' ? <Order q={q} setId={setId} res={res} finish={finish} /> :
        <Mcq q={q} setId={setId} res={res} finish={finish} />}
    {res && <>
      <div className="expl"><div className="verdict" style={{ color: res.c ? 'var(--ok)' : 'var(--bad)' }}>{res.c ? 'Correct' : 'Not quite'}</div>{q.explanation}</div>
      <button className="btn" onClick={onNext}>Next</button>
    </>}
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
  const lost = miss >= 6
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
    {!end && <button className="link" onClick={onNext}>Skip</button>}
  </>
}

function Round({ set, onDone, onNext }) {
  const R = set.round
  const groups = R.kind === 'group' ? Object.entries(R.groups) : [['Yes', R.targets]]
  const size = groups[0][1].length
  const tiles = useMemo(() => shuffle([...groups.flatMap(g => g[1]), ...(R.others || [])], hash(set.id)), [set])
  const [sel, setSel] = useState([])
  const [found, setFound] = useState([])
  const [lives, setLives] = useState(R.kind === 'group' ? 4 : 3)
  const [msg, setMsg] = useState('')
  const t0 = useRef(Date.now())
  const foundTiles = found.flatMap(f => groups.find(g => g[0] === f)[1])
  const won = found.length === groups.length
  const lost = lives <= 0
  const end = won || lost
  const rep = useRef(false)
  useEffect(() => { if (end && !rep.current) { rep.current = true; onDone(won, Date.now() - t0.current) } }, [end])
  const submit = () => {
    const hit = groups.find(g => !found.includes(g[0]) && sel.every(s => g[1].includes(s)))
    if (hit) { setFound([...found, hit[0]]); setMsg(R.kind === 'group' ? hit[0] : 'Yes!') }
    else { setLives(lives - 1); setMsg(sel.length && groups.some(g => sel.filter(s => g[1].includes(s)).length === size - 1) ? 'One away' : 'Not quite') }
    setSel([])
  }
  return <>
    <div className="top" style={{ marginBottom: 4 }}>Bonus · {R.kind === 'group' ? 'group it' : 'find them'}</div>
    <h2>{R.prompt}</h2>
    <div className={'grid' + (R.kind === 'group' ? '' : ' g4')}>
      {tiles.map(t => <button key={t} className={'tile ' + (foundTiles.includes(t) ? 'found' : sel.includes(t) ? 'on' : '')} onClick={() => { if (end || foundTiles.includes(t)) return; setSel(sel.includes(t) ? sel.filter(x => x !== t) : sel.length < size ? [...sel, t] : sel) }}>{t}</button>)}
    </div>
    <div className="lives">{'●'.repeat(Math.max(lives, 0))}{'○'.repeat(Math.max((R.kind === 'group' ? 4 : 3) - lives, 0))} {msg && <span style={{ letterSpacing: 0, marginLeft: 8, color: 'var(--fg)' }}>{msg}</span>}</div>
    {!end && <button className="btn" disabled={sel.length !== size} onClick={submit}>Submit {sel.length}/{size}</button>}
    {end && <><div className="expl"><div className="verdict" style={{ color: won ? 'var(--ok)' : 'var(--bad)' }}>{won ? 'Cleared' : 'Out of lives'}</div>{!won && groups.map(g => g[0] + ': ' + g[1].join(', ')).join(' · ')}</div><button className="btn" onClick={onNext}>Next</button></>}
    {!end && <button className="link" onClick={onNext}>Skip</button>}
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

function Card({ set, st, onExit }) {
  const ref = useRef(null)
  const isDigger = set.id === 'digger'
  const hasPick = !!st.pick
  const share = async () => {
    log('share_tap', { set_id: set.id })
    try {
      const url = await toPng(ref.current, { pixelRatio: 2, backgroundColor: '#0b0b0e' })
      const blob = await (await fetch(url)).blob()
      const file = new File([blob], set.id + '.png', { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: 'How well do you know ' + set.title + '?' }); log('share_done', { set_id: set.id, via: 'native' }) }
      else { const a = document.createElement('a'); a.href = url; a.download = set.id + '.png'; a.click(); log('share_done', { set_id: set.id, via: 'download' }) }
    } catch (e) { }
  }
  const [fb, setFb] = useState(null)
  return <>
    <div ref={ref} className="share">
      <div className="sm">{set.title}</div>
      {isDigger ? <div>
        <div className="sm" style={{ marginBottom: 8 }}>{st.stance || 'Haven\'t seen it'}</div>
        <div className="q">{st.line ? '“' + st.line + '”' : 'Haven’t watched it yet.'}</div>
        {st.chips?.length ? <div className="sm" style={{ marginTop: 12 }}>{st.chips.join(' · ')}</div> : null}
      </div> : <div>
        <div className="big"><CountUp to={st.score} /><span>/{st.total}</span></div>
        {hasPick && <div className="q" style={{ marginTop: 14 }}><span className="sm">On repeat</span><br />{st.pick}{st.why ? <><br /><span style={{ color: 'var(--mut)', fontSize: 16 }}>“{st.why}”</span></> : null}</div>}
        {st.checked?.length ? <div className="sm" style={{ marginTop: 12 }}>{st.checked.length} things heard</div> : null}
      </div>}
      <div className="brand">{getPlayer()?.name} · Can you beat it?</div>
    </div>
    <button className="btn" onClick={share}>Share card</button>
    <div style={{ height: 10 }} />
    {fb === null ? <><p style={{ textAlign: 'center', fontSize: 14, marginBottom: 8 }}>Was this fun?</p>
      <div className="row2" style={{ marginBottom: 10 }}>{[['yes', '👍 Yes'], ['meh', '😐 Meh']].map(([k, l]) => <button key={k} className="btn ghost" onClick={() => { setFb(k); log('rating', { set_id: set.id, value: k }) }}>{l}</button>)}</div></>
      : <p style={{ textAlign: 'center', fontSize: 14 }}>Thanks.</p>}
    <button className="btn ghost" onClick={onExit}>Play another set</button>
  </>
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
    <h2>Lines and picks</h2>
    {d.lines.map(l => <div className="lineitem" key={'l' + l.id}><small>{byP[l.player_id]?.name} · {l.set_id}</small>{l.body}</div>)}
    {d.picks.map(l => <div className="lineitem" key={'p' + l.id}><small>{byP[l.player_id]?.name} · {l.set_id}</small><b>{l.item}</b>{l.why ? ' — ' + l.why : ''}</div>)}
    <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(JSON.stringify(d))}>Copy raw JSON</button>
  </div>
}
