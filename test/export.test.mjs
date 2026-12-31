import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build, fetchNotice } from '../build.mjs'
import { ingest, compile, local } from '../lib/notice.mjs'
import { csv, calendar, auditRows, fields } from '../lib/formats.mjs'

const root=dirname(dirname(fileURLToPath(import.meta.url)))
const text=p=>readFileSync(join(root,p),'utf8')
const json=p=>JSON.parse(text(p))
const allow=json('allow.json'),reviews=json('review.json'),ledger=json('data/observations.json')
const audits=auditRows(text('SOURCES-CHECK.csv')), data=json('data/strikes.json')
const at='2026-12-30T06:00:00Z'
function item(changes={}) {
  return {c:['london'],k:'metro',id:'action',st:'ok',t:['Notice','Tube strike'],d:['Service','Drivers'],
    chk:at,src:[['Transport for London',1,allow.tfl.url]],
    r:[['2027-01-03T08:00+00:00','2027-01-03T12:00+00:00']],...changes}
}
function feed(events=[item()],updated='2026-12-30T08:00:00Z',off=[]) {
  return {updated,cities:{london:{}},events,off}
}
const review={id:'gb-example',bindings:['action'],source:'tfl',service:'Tube',mode:'metro',scope:'London',cities:['London'],
  timezone:'Europe/London',from:'2027-01-03T08:00+00:00',to:'2027-01-03T12:00+00:00',summary:'Drivers.'}
const compileTest=(db,override={})=>compile(db,allow,[{...review,...override}],[{id:'gb-example',url:allow.tfl.url,source_check:'verified',reviewed_at:at}])
const initial=ingest(feed(),null,allow)
const tomorrow='2026-12-31T09:00:00Z'
const other=item({id:'another'})
test('off keeps the UID and cancels, including a missing feed check',()=>{
  const changed=ingest(feed([other],tomorrow,[{...item(),chk:undefined,st:undefined,src:undefined,u:allow.tfl.url}]),initial,allow)
  const {rows:[r]}=compileTest(changed)
  assert.equal(r.status,'cancelled')
  assert.equal(r.checked_at,null)
  const ics=calendar({strikes:[r],updated:tomorrow},[review])
  assert.match(ics,/UID:gb-example@/)
  assert.match(ics,/STATUS:CANCELLED/)
})
test('postponement, suspension and cancellation survive expiry',()=>{
  for(const status of ['postponed','suspended','cancelled']) {
    const db=ingest(feed([item({status})],'2027-01-08T00:00:00Z'),initial,allow)
    assert.equal(compileTest(db).rows[0].status,status)
  }
})
test('two reschedules keep the ID, prior dates, initial observation and actual chk',()=>{
  let db=initial
  for(const d of ['04','06']) {
    const r=[['2027-01-'+d+'T08:00+00:00','2027-01-'+d+'T12:00+00:00']]
    db=ingest(feed([item({r})],'2026-12-31T'+d+':00:00Z'),db,allow)
  }
  const row=compileTest(db).rows[0]
  assert.equal(row.id,'gb-example')
  assert.equal(row.start_date,'2027-01-06')
  assert.deepEqual(row.previous_dates,['2027-01-03','2027-01-04'])
  assert.equal(row.first_seen,'2026-12-30')
  assert.equal(row.checked_at,at)
  assert.equal(row.source_check,'changed')
})
test('a range with no upstream ID uses the declared prior date',()=>{
  let db=ingest(feed([item({id:undefined})]),null,allow)
  const moved=item({id:undefined,previous_dates:['2027-01-03'],r:[['2027-01-07T08:00+00:00','2027-01-07T12:00+00:00']]})
  db=ingest(feed([moved],tomorrow),db,allow)
  const result=compileTest(db,{bindings:['london-metro-2027-01-03']})
  assert.equal(result.rows[0].start_date,'2027-01-07')
  assert.equal(result.rows[0].id,'gb-example')
  assert.equal(result.excluded.length,0)
})
test('delisted entries stay, expire by the feed clock and do not inherit another chk',()=>{
  const db=ingest(feed([other],'2027-01-03T12:01:00Z'),initial,allow)
  const r=compileTest(db).rows[0]
  assert.equal(r.status,'ended')
  assert.equal(r.checked_at,at)
  assert.equal(r.id,'gb-example')
})
test('all-day expiry uses the local date, including summer offsets',()=>{
  const fullDay=item({r:[['2027-01-03T00:00+00:00','2027-01-03T23:59+00:00']]})
  const db=ingest(feed([fullDay],'2027-01-03T21:00:00Z'),initial,allow)
  const bounds={from:'2027-01-03',to:'2027-01-03'}
  assert.equal(compileTest(db,bounds).rows[0].status,'confirmed')
  assert.equal(compileTest({...db,updated:'2027-01-04T00:00:00Z'},bounds).rows[0].status,'ended')
  for(const zone of ['Europe/Lisbon','Atlantic/Canary']) {
    assert.equal(local('2026-12-31T23:30:00Z',zone),'2026-12-31T23:30')
    assert.equal(local('2026-07-01T23:30:00Z',zone),'2026-07-02T00:30')
  }
})
test('unknown URL, even with an official flag, goes to review',()=>{
  const bad=item({id:'new',src:[['Official',1,'https://example.org/notice']]})
  const db=ingest(feed([item(),bad]),null,allow)
  const result=compileTest(db)
  assert.equal(result.rows.length,1)
  assert.equal(result.excluded[0][0],'new')
  assert.match(result.excluded[0][4],/Unlisted/)
  assert.match(result.excluded[0][5],/example.org/)
})
test('terms from a familiar hostname cannot approve a different page',()=>{
  const bad=item({id:'new',src:[['Official',1,allow.tfl.url+'?other=1']]})
  const db=ingest(feed([item(),bad]),null,allow)
  assert.equal(compileTest(db).excluded[0][3],'pending')
})
test('only numeric register pagination maps to the reviewed Italian source',()=>{
  const url='https://scioperi.mit.gov.it/scioperi'
  assert.equal(allow.it1.url,url)
  const observe=suffix=>ingest(feed([item(),item({id:'italy',src:[['MIT',1,url+suffix]]})]),null,allow).entries.italy
  for(const suffix of ['','?page=2','?page=3','?page=14']) {
    const entry=observe(suffix)
    assert.deepEqual(entry.sources,['it1'])
    assert.deepEqual(entry.unknown,[])
  }
  for(const suffix of ['?page=0','?page=3&other=1','?page=abc','/other']) {
    assert.equal(observe(suffix).unknown.length,1)
  }
})
test('the register has searchable reviewed facts and a stable URL in every export',()=>{
  const url='https://scioperi.mit.gov.it/scioperi'
  const schema=json('data/schema.json').$defs.strike
  assert(schema.required.includes('source_locator'))
  assert(schema.properties.source_locator)
  assert(fields.includes('source_locator'))
  for(const r of data.strikes) {
    const review=reviews.find(v=>v.id===r.id)
    if(review.source!=='it1') {
      assert.equal(r.source_locator,review.source_locator??null)
      continue
    }
    assert.equal(r.source_url,url)
    assert.equal(r.source_locator,review.source_locator)
    assert(r.source_locator.startsWith(review.from.slice(0,10).split('-').reverse().join('/')))
    assert(r.source_locator.length>25)
  }
  for(const file of ['allow.json','SOURCES-CHECK.csv','data/strikes.json','data/strikes.csv','calendar/europe.ics'])
    assert(!text(file).includes(url+'?'),file)
  const missing=structuredClone(reviews)
  delete missing.find(r=>r.source==='it1').source_locator
  assert.throws(()=>compile(ledger,allow,missing,audits),/locator/)
})
test('works, a fire, holiday service and an explicit opt-out are not strikes',()=>{
  const notices=['Engineering works','Fire damage','Holiday timetable','Strike reference'].map((t,i)=>item({id:'x'+i,t:[t,t],s:i===3?0:undefined}))
  const result=ingest(feed([item(),...notices]),null,allow)
  assert.deepEqual(Object.keys(result.entries),['action'])
})
test('malformed dates, ambiguous keys, links, missing chk and stale input fail',()=>{
  for(const input of [null,{},feed([]),feed([item({chk:undefined})]),feed([item({chk:'2026-02-31T09:00:00Z'})]),
    feed([item({r:[['bad','bad']]})]),feed([item({src:[['Fake',1,'file:example']]})]),
    feed([item(),item()]),feed([item({chk:tomorrow})]),feed([item()],'2025-01-01T00:00:00Z')])
    assert.throws(()=>ingest(input,initial,allow))
})
test('both total volume and strike coverage have drop guards',()=>{
  const many=Array.from({length:10},(_,i)=>item({id:'action'+i}))
  const db=ingest(feed(many),null,allow)
  assert.throws(()=>ingest(feed([item()],tomorrow),db,allow),/Sudden drop/)
  assert.throws(()=>ingest(feed(many.map((e,i)=>({...e,s:i?0:1})),tomorrow),db,allow),/Sudden drop: strikes/)
})
test('CSV escapes formula prefixes, commas and quotes, and removes embedded newlines',()=>{
  for(const p of ['=','+','-','@',' \t='])assert.equal(csv([[p+'1']]),"'"+p+'1\r\n')
  assert.equal(csv([['a"b,c','one\ntwo',['Porto','Lisbon']]]),'"a""b,c",one two,Porto; Lisbon\r\n')
})
test('a withdrawn open-ended action matches its original ID even when off lacks noend',()=>{
  const action=item({id:undefined,noend:1})
  const begin=ingest(feed([action]),null,allow)
  const withdrawal={...action,st:undefined,src:undefined,noend:undefined,chk:undefined,u:allow.tfl.url}
  const after=ingest(feed([other],tomorrow,[withdrawal]),begin,allow)
  const r=compileTest(after,{bindings:['london-metro-open'],from:'2026-12-01',to:null}).rows[0]
  assert.equal(r.id,'gb-example')
  assert.equal(r.status,'cancelled')
  assert.equal(r.start_date,'2026-12-01')
  assert.equal(r.end_date,null)
})
test('a revised end date cannot retain the old verified date range',()=>{
  const allDay=day=>item({r:[['2027-01-03T00:00+00:00','2027-01-'+day+'T23:59+00:00']]})
  const db=ingest(feed([allDay('05')],tomorrow),initial,allow)
  const r=compileTest(db,{from:'2027-01-03',to:'2027-01-04'}).rows[0]
  assert.equal(r.end_date,'2027-01-05')
  assert.equal(r.source_check,'changed')
  assert.equal(r.summary,'Dates now 2027-01-03 to 2027-01-05, previously 2027-01-03 to 2027-01-04. Check the official notice for service details.')
})
test('a partial-day revision cannot silently turn into a full-day notice',()=>{
  const r=compileTest(initial,{from:'2027-01-03',to:'2027-01-03'}).rows[0]
  assert.equal(r.start_at,'2027-01-03T08:00:00+00:00')
  assert.equal(r.end_at,'2027-01-03T12:00:00+00:00')
})
test('a changed official flag cannot reuse a manual corroboration',()=>{
  const db=ingest(feed([item({src:[['Official',1,'https://example.org/new']]}),other]),null,allow)
  assert.throws(()=>compileTest(db,{independent:true}),/No publishable/)
})
test('invalid off status and impossible offsets are rejected',()=>{
  assert.throws(()=>ingest(feed([other],tomorrow,[item({status:'unknown'})]),initial,allow))
  assert.throws(()=>ingest(feed([item({chk:'2026-12-30T06:00:00+14:59'})]),null,allow))
})
test('published outputs and source checks agree',()=>{
  assert.equal(data.count,data.strikes.length)
  assert.equal(new Set(data.strikes.map(r=>r.id)).size,data.count)
  assert.equal(text('data/strikes.json').trim().split('\n').length,data.count+2)
  assert.equal(text('data/strikes.csv'),csv([fields,...data.strikes.map(r=>fields.map(k=>r[k]))]))
  const {rows}=compile(ledger,allow,reviews,audits)
  assert.deepEqual(rows,data.strikes)
  for(const r of rows) {
    assert(audits.some(a=>a.id===r.id && a.url===r.source_url && a.source_check==='verified'))
    assert.equal(r.checked_at,ledger.entries[reviews.find(v=>v.id===r.id).bindings[0]].checked_at)
    for(const t of [r.start_at,r.end_at].filter(Boolean)) assert.equal(local(t,r.timezone),t.slice(0,16))
  }
  const ics=text('calendar/europe.ics')
  assert(!/(?<!\r)\n/.test(ics))
  assert(ics.split('\r\n').every(l=>Buffer.byteLength(l)<=75))
  assert.equal(ics,calendar(data,reviews))
  assert.equal(new Set(ics.match(/^UID:.+/gm)).size,ics.match(/^BEGIN:VEVENT/gm).length)
})
test('invalid HTTP responses or a collapsed feed cannot overwrite outputs',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'strikes-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  mkdirSync(join(dir,'data'))
  const files=['data/observations.json','data/strikes.json','data/strikes.csv','README.md','review.json','allow.json','SOURCES-CHECK.csv','excluded.csv','chart.svg']
  for(const f of files)copyFileSync(join(root,f),join(dir,f))
  const ok=body=>new Response(body,{headers:{'Content-Type':'application/json'}})
  for(const request of [async()=>{throw Error('offline')},async()=>new Response('',{status:503}),
    async()=>new Response('<html>'),async()=>ok('{'),async()=>ok('{"events":[]}'),
    async()=>ok(JSON.stringify(feed([item()],'2026-12-30T07:15:00Z')))]) {
    await assert.rejects(build(['--update'],dir,request))
    for(const f of files)assert(readFileSync(join(root,f)).equals(readFileSync(join(dir,f))))
  }
  await fetchNotice(async (url,options)=>{
    assert.equal(url,'https://esim.feivora.com/api/notice')
    assert.equal(options.redirect,'error')
    return ok('{}')
  })
})
test('rebuilding twice is byte stable, including the SVG and README',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'strikes-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  mkdirSync(join(dir,'data'))
  for(const f of ['data/observations.json','README.md','review.json','allow.json','SOURCES-CHECK.csv'])
    copyFileSync(join(root,f),join(dir,f))
  const files=['data/strikes.json','data/strikes.csv','calendar/europe.ics','data/observations.json','README.md','excluded.csv','chart.svg']
  const result=()=>files.map(f=>readFileSync(join(dir,f)))
  await build([],dir)
  const a=result()
  await build([],dir)
  assert.deepEqual(a,result())
  for(const f of files)assert(readFileSync(join(root,f)).equals(readFileSync(join(dir,f))),f)
  assert.throws(()=>readFileSync(join(dir,'chart.png')),{code:'ENOENT'})
})
test('execute both exact README examples with a local CSV transport',()=>{
  const readme=text('README.md')
  const url='https://raw.githubusercontent.com/feivora/europe-transport-strikes/main/data/strikes.csv'
  const blocks=[...readme.matchAll(/\x60{3}(python|js|text)\n([\s\S]*?)\n\x60{3}/g)]
  assert.equal(blocks.length,4)
  const file=pathToFileURL(resolve(root,'data/strikes.csv')).href
  for(const i of [0,2]) {
    const code=blocks[i][2]
    assert.equal(code.split('\n').length,2)
    assert(code.includes(url))
    const result=i===0?spawnSync(process.platform==='win32'?'python':'python3',['-B','-c',code.replace(url,file)],{encoding:'utf8'}):
      spawnSync(process.execPath,['--input-type=module','-e',
        "import {readFileSync} from 'node:fs'\nconst fetch=async url=>new Response(readFileSync(new URL(url)))\n"+code.replace(url,file)],{encoding:'utf8'})
    assert.equal(result.status,0,result.stderr??String(result.error))
    assert.equal(result.stdout.trim(),blocks[i+1][2])
  }
})
