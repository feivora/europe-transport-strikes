import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { ingest, compile, instant, record } from './lib/notice.mjs'
import { csv, fields, calendar, auditRows, readme } from './lib/formats.mjs'
import { chart } from './chart.mjs'

const root=dirname(fileURLToPath(import.meta.url))
const endpoint='https://esim.feivora.com/api/notice'
const pretty=x=>JSON.stringify(x,null,2)+'\n'
export async function fetchNotice(request=fetch) {
  const response=await request(endpoint,{redirect:'error',signal:AbortSignal.timeout(20000)})
  assert(response.ok && response.status===200,'Notice HTTP '+response.status)
  assert(/^application\/json\b/i.test(response.headers.get('content-type')??''),'Expected JSON')
  const bytes=await response.arrayBuffer()
  assert(bytes.byteLength<=4_000_000,'Response too large')
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
}
export async function build(args=[],dir=root,request=fetch,now=Date.now()) {
  const read=p=>readFileSync(join(dir,p),'utf8')
  const json=p=>JSON.parse(read(p))
  const allow=json('allow.json'),review=json('review.json'),audits=auditRows(read('SOURCES-CHECK.csv'))
  const ledger='data/observations.json'
  let db
  if (args.length===2 && args[0]==='--history') {
    assert(!existsSync(join(dir,ledger)),'History import requires a fresh ledger')
    for(const f of readdirSync(args[1]).filter(x=>x.endsWith('.json')).sort()) {
      db=ingest(JSON.parse(readFileSync(join(args[1],f),'utf8')),db,allow,true)
    }
  } else {
    db=json(ledger)
    assert(record(db.entries) && instant(db.updated) && [db.notices,db.strikes,db.official].every(Number.isSafeInteger))
    if(args.length===1 && args[0]==='--update') {
      const feed=await fetchNotice(request)
      assert(Date.parse(feed.updated)<=Date.now()+300000,'Future feed')
      db=ingest(feed,db,allow)
    } else if(args.length===2 && args[0]==='--file') {
      db=ingest(JSON.parse(readFileSync(args[1],'utf8')),db,allow)
    } else assert(!args.length,'Use --file PATH, --update or no arguments')
  }
  const {rows,excluded}=compile(db,allow,review,audits)
  const meta={updated:db.updated,count:rows.length,license:'CC-BY-4.0',
    homepage:'https://esim.feivora.com/en/europe-strike-calendar/'}
  const data={...meta,strikes:rows}
  const source=JSON.stringify(meta).slice(0,-1)+',"strikes":[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n]}\n'
  const out={
    [ledger]:pretty(db),'data/strikes.json':source,
    'data/strikes.csv':csv([fields,...rows.map(r=>fields.map(k=>r[k]))]),
    'excluded.csv':csv([['id','first_seen','feed_start_date','source_check','reason','references'],...excluded]),
    'calendar/europe.ics':calendar(data,review),'chart.svg':chart(data),'README.md':readme(read('README.md'),data,now)
  }
  if (existsSync(join(dir,'data/strikes.json'))) {
    const prior=json('data/strikes.json')
    assert(prior.count===prior.strikes.length && rows.length>=prior.count*0.7,'Sudden drop: published rows')
    const retained=new Set(rows.map(r=>r.id))
    assert(prior.strikes.every(r=>retained.has(r.id) || excluded.some(x=>x[0]===r.id)),'Lost published IDs')
  }
  // All validation and rendering precede the first output write.
  for(const [path,value] of Object.entries(out)) {
    const dest=join(dir,path)
    if(existsSync(dest) && readFileSync(dest).equals(Buffer.from(value))) continue
    mkdirSync(dirname(dest),{recursive:true})
    writeFileSync(dest,value)
  }
  return {data,excluded}
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const {data,excluded}=await build(process.argv.slice(2))
  console.log(data.updated, data.count+' entries, '+excluded.length+' excluded')
}
