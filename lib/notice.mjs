import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'

const token = s => createHash('sha256').update(s).digest('hex').slice(0,16)
const english = /^[\x20-\x7E\u00C0-\u024F\u2000-\u206F]+$/u
export const statuses = ['announced','confirmed','cancelled','suspended','postponed','ended']
export const live = s => s === 'announced' || s === 'confirmed'
export const record = x => x !== null && typeof x === 'object' && !Array.isArray(x)
export const date = x => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) &&
  Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x
export const instant = x => typeof x === 'string' && date(x.slice(0,10)) &&
  /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.test(x)
export function local(iso, zone) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',
    day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso))
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]))
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute
}
const slug = x => typeof x === 'string' && /^[a-z0-9][a-z0-9_-]{0,80}$/i.test(x)
function host(s) {
  assert(typeof s === 'string' && s.length <= 2048)
  const u = new URL(s)
  assert(u.protocol === 'https:' && !u.username && !u.password && !u.port, 'Invalid source URL')
  return u.hostname
}
function words(x) {
  assert(Array.isArray(x) && x.length >= 2 && x.every(s=>typeof s==='string' && s.trim()), 'Invalid notice text')
  return x.join(' ')
}
function classify(e, off) {
  const copy = words(e.t)+' '+(off?'':words(e.d))
  assert([undefined,0,1].includes(e.s))
  if (e.s != null) return Boolean(e.s)
  return off || e.st === 'union' || /\u7f62\u5de5|\u7f77\u5de5|\b(?:strikes?|walkouts?|huelgas?|paros?|industrial action)\b/i.test(copy)
}
function stateOf(e, off) {
  const st = e.status ?? e.st
  if (statuses.includes(st)) return st
  if (off) {
    if (/\bsuspend/i.test(e.t[1])) return 'suspended'
    if (/\bpostpon/i.test(e.t[1])) return 'postponed'
    if (/\bended\b/i.test(e.t[1])) return 'ended'
    return 'cancelled'
  }
  assert(['ok','union','open'].includes(st),'Unexpected status')
  return st==='ok'?'confirmed':'announced'
}
const register = 'https://scioperi.mit.gov.it/scioperi'
function references(e,off,allow) {
  const list = off && !e.src ? [['',0,e.u]] : e.src
  assert(Array.isArray(list) && list.length,'Missing references')
  const sources = [], unknown = []
  for (const item of list) {
    assert(Array.isArray(item) && item.length===3 && typeof item[0]==='string' && [0,1].includes(item[1]))
    const [,flag,url] = item, hostname = host(url)
    // Historical feeds link to moving page numbers. Only this exact register has aliases.
    const canonical = url.startsWith(register) && /^\?page=[1-9]\d*$/.test(url.slice(register.length)) ? register : url
    const key = Object.keys(allow).find(k=>allow[k].url===canonical)
    if (key) sources.push(key)
    else if (flag || off) unknown.push(hostname+'#'+token(url))
  }
  return {sources:[...new Set(sources)].sort(), unknown:[...new Set(unknown)].sort()}
}

// Keep a compact ledger of strike observations, without titles, page text or media URLs.
export function ingest(input, prev, allow, archive=false) {
  assert(record(input) && instant(input.updated) && input.updated.endsWith('Z'),'Invalid updated')
  const {updated,events,off,cities} = input
  assert(record(cities) && Object.keys(cities).length && Array.isArray(events) && events.length &&
    Array.isArray(off) && events.length+off.length < 5000,'Invalid feed')
  assert(!prev || Date.parse(updated)>=Date.parse(prev.updated),'Older feed')
  const notices = events.length+off.length
  const entries = structuredClone(prev?.entries ?? {})
  let strikes = 0, official = 0
  const seen = new Set()
  for (const [items,removed] of [[events,false],[off,true]]) for (const e of items) {
    assert(record(e) && (e.id===undefined || slug(e.id)), 'Invalid notice')
    const isStrike = classify(e,removed)
    const refs = references(e,removed,allow)
    if (e.chk != null) assert(instant(e.chk) && (archive || Date.parse(e.chk)<=Date.parse(updated)), 'Invalid chk')
    if (removed) {
      assert(e.status===undefined || ['suspended','cancelled','postponed','ended'].includes(e.status),'Bad off status')
      assert(e.st===undefined || ['ok','open','union','suspended','cancelled','postponed','ended'].includes(e.st),'Bad off state')
    } else {
      assert(instant(e.chk),'Missing chk')
      assert(['ok','open','union',...statuses].includes(e.status ?? e.st),'Bad state')
    }
    assert([undefined,0,1].includes(e.noend))
    const bare = removed && !e.r && !e.k && !e.c
    if (!bare) {
      assert(Array.isArray(e.c) && e.c.length && e.c.every(c=>slug(c)&&Object.hasOwn(cities,c)), 'Bad place')
      assert(['metro','plane','train','bus','ferry','tram'].includes(e.k) && Array.isArray(e.r) && e.r.length, 'Bad mode or range')
      for (const pair of e.r) assert(Array.isArray(pair) && pair.length===2 && pair.every(instant) &&
        Date.parse(pair[1])>Date.parse(pair[0]), 'Invalid range')
    }
    if (!isStrike) continue
    strikes++
    if (refs.sources.some(s=>allow[s].evidence)) official++
    const state = stateOf(e,removed)
    const previous = e.previous_dates ?? []
    assert(Array.isArray(previous) && previous.every(date), 'Invalid previous_dates')
    // Withdrawals can keep several display ranges but omit the open-ended flag.
    // A matching official page and place distinguish them from another local call.
    const openKey = bare ? null : e.id ?? e.c[0]+'-'+e.k+'-open'
    const priorOpen = removed && openKey && entries[openKey]?.start===null &&
      refs.sources.some(k=>allow[k].evidence && entries[openKey].sources.includes(k))
    const openEnded = e.noend || priorOpen
    const ranges = bare?[[null,null]]:openEnded?[e.r[0]]:e.r
    for (const [start,end] of ranges) {
      const prefix = bare?'':e.c[0]+'-'+e.k+'-'
      const ordinary = bare?'off-'+host(e.u):prefix+(openEnded?'open':start.slice(0,10))
      let key = e.id ? e.id+(ranges.length>1?'-'+start.slice(0,10):'') : ordinary
      if (!e.id && !bare) {
        const candidates = Object.keys(entries).filter(k=>k.startsWith(prefix) &&
          (previous.includes(k.slice(prefix.length)) || entries[k].start?.slice(0,10)===start.slice(0,10)))
        if (!Object.hasOwn(entries,key) && candidates.length===1) key=candidates[0]
      }
      assert(!seen.has(key),'Ambiguous identity: '+key)
      seen.add(key)
      const old = entries[key]
      const moved = old?.start && start && !openEnded && old.start.slice(0,10)!==start.slice(0,10)
      const previous_dates = [...new Set([...(old?.previous_dates??[]),...previous,
        ...(moved?[old.start.slice(0,10)]:[])])].filter(d=>d!==start?.slice(0,10)).sort()
      const current = {start:openEnded?null:start,end:openEnded?null:end,state,off:removed,
        checked_at:e.chk??null,first_seen:old?.first_seen??updated.slice(0,10),
        previous_dates,...refs}
      if (removed && !e.status && !statuses.includes(e.st)) current.inferred=true
      entries[key]=current
    }
  }
  if (!archive && prev) {
    for (const [key,value] of Object.entries({notices,strikes,official})) {
      assert(value >= 0.7*prev[key], 'Sudden drop: '+key)
    }
  }
  assert(strikes && official,'Missing strike coverage')
  const next={updated,notices,strikes,official,entries:Object.fromEntries(Object.entries(entries).sort(([a],[b])=>a<b?-1:a>b?1:0))}
  if (updated===prev?.updated) assert.deepEqual(next,prev,'Changed feed without a new timestamp')
  return next
}

const reasons = {
  'off-www.thejournal.ie':'Aer Lingus, December stoppages: media report of suspension, no official notice found.',
  'off-forbes.es':'Barcelona airport security, December: withdrawal reported by media without an official notice.',
  'barcelona-plane-2027-01-01':'Barcelona airport security: conditional action reported by media.',
  'barcelona-plane-2027-01-05':'Barcelona airport security: conditional action reported by media.',
  'brussels-plane-open':'Belgian air traffic control: unofficial report without a definite strike date.',
  'brussels-plane-2026-12-22':'Belgian air traffic control: unofficial report without a definite strike date.',
  'charleroi-police':'Charleroi airport police action: media reports, no official strike confirmation.',
  'ligne-l-strike':'Paris Line L: media reports of a union call, no operator notice found.',
  'spain-bus-strike':'Spanish road transport: unions and media, no official confirmation.',
  'lyon-metro-jan':'Lyon January extension: conflicting reports without a confirmed operator schedule.'
}
export function reason(key,entry,allow) {
  if(key.startsWith('lisbon-metro-')) return ['unreachable','Lisbon Metro page could not be reopened for review.']
  if(entry.sources.includes('porto')) return ['unreachable','Metro do Porto returned HTTP 500. No independent official confirmation found.']
  if(reasons[key]) return ['unverified',reasons[key]]
  if(entry.unknown.length) return ['pending','Unlisted source. Review the exact URL and publisher before inclusion.']
  if(entry.sources.some(k=>allow[k]?.evidence)) return ['pending','Known page, new notice. Check the event and add a review.']
  return ['unverified','No eligible operator, regulator or government notice.']
}
export function compile(db,allow,review,audits) {
  const bound=new Set(), ids=new Set(), excluded=[], rows=[]
  for(const item of review) {
    const {id,bindings,source,service,cities,scope,mode,timezone,summary}=item
    assert(slug(id) && /^[a-z]{2}-/.test(id) && !ids.has(id),'Duplicate or invalid ID')
    ids.add(id)
    assert([service,scope,mode,summary,...cities].every(x=>english.test(x) && !x.includes(';')))
    const pub=allow[source]
    assert(pub?.evidence && ['government','regulator','operator'].includes(pub.kind),'Not approved')
    host(pub.url)
    const source_locator=item.source_locator??null
    if(pub.url===register || source_locator!==null) {
      assert(typeof source_locator==='string' && english.test(source_locator) && source_locator.trim(), 'Missing or invalid source locator: '+id)
      if(pub.url===register) assert(source_locator.startsWith(item.from.slice(0,10).split('-').reverse().join('/')),
        'Register locator must start with the reviewed date: '+id)
    }
    const audit=audits.find(a=>a.id===id && a.url===pub.url && a.source_check==='verified')
    assert(audit && instant(audit.reviewed_at),'Missing official review: '+id)
    const inputs=bindings.map(key=>{
      assert(!bound.has(key) && Object.hasOwn(db.entries,key),'Missing or duplicate binding: '+key)
      bound.add(key)
      return db.entries[key]
    })
    const e=inputs[0]
    const unfamiliar=inputs.some(o=>o.unknown.some(ref=>!(o.off && item.independent && item.feed_reference===ref)))
    const sourceOK=item.independent || inputs.every(o=>o.sources.includes(source))
    if (unfamiliar || !sourceOK) {
      excluded.push([id,e.first_seen,e.start?.slice(0,10)??'', 'pending','Official link changed or missing. Check the new source.',inputs.flatMap(o=>o.unknown).join('; ')])
      continue
    }
    let from=item.from, to=item.to, status=e.inferred && item.off_status ? item.off_status : e.state
    const expectedStart=item.feed_start??(from.includes('T')?from:(item.feed_date??from)+'T00:00')
    const expectedEnd=item.feed_end??(to?.includes('T')?to:to+'T23:59')
    const moved=e.start && (e.start.slice(0,16)!==expectedStart.slice(0,16) ||
      e.end.slice(0,16)!==expectedEnd.slice(0,16))
    if(e.start) {
      assert(local(e.start,timezone)===e.start.slice(0,16) && local(e.end,timezone)===e.end.slice(0,16),'Feed offset mismatch: '+id)
    }
    if (moved) {
      from=e.start
      to=e.end
      if (from.slice(11,16)==='00:00' && to.slice(11,16)==='23:59') {
        from=from.slice(0,10)
        to=to.slice(0,10)
      }
    }
    const start_date=from.slice(0,10), end_date=to?.slice(0,10)??null
    const utc=x=>new Date(x).toISOString()
    const time=x=>{
      if(!x || date(x)) return null
      assert(instant(x) && local(x,timezone)===x.slice(0,16),'Wrong offset: '+id)
      return x.replace(/(T\d\d:\d\d)(?=Z|[+-])/,'$1:00')
    }
    const start_at=time(from),end_at=time(to)
    assert(date(start_date) && (!end_date || date(end_date) && end_date>=start_date) &&
      (!end_at || start_at && utc(start_at)<utc(end_at)), 'Invalid reviewed dates')
    assert(statuses.includes(status))
    const reviewedStatus=item.off_status??item.reviewed_status??'confirmed'
    const changed=moved || reviewedStatus!==status
    const span=(a,b)=>a.slice(0,10)+(b && b.slice(0,10)!==a.slice(0,10)?' to '+b.slice(0,10):'')
    const was=span(expectedStart,item.to==null?null:expectedEnd), is=span(start_date,end_date)
    const differences=[
      ...(moved?[was===is?'The hours have changed.':'Dates now '+is+', previously '+was+'.']:[]),
      ...(reviewedStatus!==status?['Status now '+status+', previously '+reviewedStatus+'.']:[])
    ].join(' ')+' Check the official notice for service details.'
    if (live(status) && end_date && (end_at ? Date.parse(end_at)<=Date.parse(db.updated) :
      end_date<local(db.updated,timezone).slice(0,10))) status='ended'
    rows.push({id,country:id.slice(0,2).toUpperCase(),service,mode,scope,cities,start_date,end_date,
      start_at,end_at,timezone,status,previous_dates:e.previous_dates,
      summary:changed?differences:summary,
      first_seen:inputs.map(o=>o.first_seen).sort()[0],checked_at:e.checked_at,
      publisher:pub.publisher,source_url:pub.url,source_locator,source_check:changed?'changed':'verified',
      reviewed_at:audit.reviewed_at})
  }
  for(const [key,e] of Object.entries(db.entries)) if(!bound.has(key)) {
    const [state,note]=reason(key,e,allow)
    excluded.push([key,e.first_seen,e.start?.slice(0,10)??'',state,note,
      [...e.sources.map(s=>allow[s].url),...e.unknown].join('; ')])
  }
  assert(rows.length,'No publishable records')
  rows.sort((a,b)=>a.start_date===b.start_date?(a.id<b.id?-1:1):a.start_date<b.start_date?-1:1)
  return {rows,excluded}
}
