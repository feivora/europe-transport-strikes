import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chart } from '../chart.mjs'
import { readme, freshness } from '../lib/formats.mjs'

const updated='2026-12-30T07:14:00Z'
const strike=(id,start,end=start,status='confirmed')=>({
  id,service:'A & B',country:'GB',cities:['London'],scope:'London',start_date:start,end_date:end,status
})
const render=strikes=>chart({updated,strikes})

test('one mark per overlapping window, including both ends and excluding open or inactive dates',()=>{
  const rows=[
    strike('past','2026-12-29'),strike('overlap','2026-12-24','2026-12-30'),
    strike('today','2026-12-30'),strike('open','2026-12-30',null),
    strike('second','2027-01-03','2027-01-05','announced'),
    strike('paused','2027-01-03','2027-01-05','suspended'),
    ...['cancelled','postponed','ended'].map(s=>strike(s,'2027-01-12','2027-01-16',s)),
    strike('last','2027-02-28','2027-03-03'),strike('later','2027-03-01')
  ]
  const svg=render(rows)
  assert.match(svg,/<svg [^>]*width="1600"/)
  assert.match(svg,/A &amp; B/)
  assert.match(svg,/30 Dec 2026.*28 Feb 2027/)
  const axis=svg.split('Place and service</text>')[1].split('<g data-id=')[0]
  assert.deepEqual([...axis.matchAll(/>(\d+ \w+)<\/text>/g)].map(m=>m[1]),['1 Jan','15 Jan','1 Feb','15 Feb'])
  assert.deepEqual([...svg.matchAll(/data-id="([^"]+)"/g)].map(m=>m[1]),['overlap','today','second','paused','last'])
  assert.match(svg,/data-id="paused"[^>]+data-status="suspended"[^>]*>[^]*?<rect [^>]*fill="none"[^]*?<path /)
  assert.equal(svg,render(rows))
  assert.doesNotMatch(svg,/<(?:script|image|foreignObject)\b|\bhref=|linearGradient/i)
})

test('headlines and the time axis follow the feed even with no matches',()=>{
  const london=id=>({...strike(id,'2027-01-03','2027-01-04','suspended'),service:'London Underground'})
  const rows=[london('one'),london('two')]
  assert.match(render(rows),/Two London Tube strikes suspended/)
  assert.doesNotMatch(render([rows[0]]),/Two London/)
  const later=chart({updated:'2027-02-01T00:00:00Z',strikes:rows})
  assert.match(later,/No dated strikes listed/)
  assert.doesNotMatch(later,/data-id=/)
  assert.match(later,/1 Feb 2027.*28 Mar 2027/)
})

test('a shared table heading never hides a mix of announced and confirmed calls',()=>{
  const template=readFileSync(new URL('../README.md',import.meta.url),'utf8')
  const one={...strike('one','2027-01-03'),source_url:'https://example.org/',summary:'Details.',checked_at:updated}
  const sample=strikes=>readme(template,{updated,strikes},Date.parse(updated)).split('<!-- sample -->')[1].split('<!-- /sample -->')[0]
  assert.match(sample([one]),/\| Local dates \| Confirmed strikes \|/)
  assert.match(sample([{...one,status:'announced'}]),/\| Local dates \| Announced strikes \|/)
  const mixed=sample([one,{...one,id:'two',status:'announced'}])
  assert.match(mixed,/\| Status \|/)
  assert.match(mixed,/\| confirmed \|/)
  assert.match(mixed,/\| announced \|/)
  assert.match(sample([]),/No dated action/)
})

test('the page warns once no strike notice has been checked for three days',()=>{
  const at='2026-12-30T07:14:00Z',limit=Date.parse(at)+3*86400000
  const data={updated,strikes:[{checked_at:null},{checked_at:at},{checked_at:'2026-12-25T01:56:00Z'}]}
  assert.equal(freshness(data,limit),'Last strike check: **30 Dec 2026, 07:14 UTC**')
  assert.match(freshness(data,limit+1),/may be out of date[^]*30 Dec 2026, 07:14 UTC/)
  // A newer feed or job run must not hide old checks.
  assert.match(freshness({...data,updated:'2027-01-05T00:00:00Z'},Date.parse('2027-01-05T00:00:00Z')),/may be out of date/)
  assert.match(freshness({strikes:[{checked_at:null}]},limit),/may be out of date/)
  const page=readme(readFileSync(new URL('../README.md',import.meta.url),'utf8'),{updated,strikes:[]},limit)
  assert(page.indexOf('out of date')<page.indexOf('chart.svg'))
})

test('README uses the daily SVG and the submission PNG stays outside the refresh job',()=>{
  const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
  const page=read('README.md'),job=read('.github/workflows/update.yml')
  for(const s of [page,job]) {
    assert.match(s,/chart\.svg/)
    assert.doesNotMatch(s,/chart\.png/)
  }
  assert(page.indexOf('chart.svg')<page.indexOf('## Current and upcoming strikes'))
  assert(page.indexOf('<!-- /sample -->')<page.indexOf('[Download CSV]'))
  const why=page.split('## Why this exists\n')[1].split('\n## ')[0].trim()
  assert(why.length && why.split(/\s+/).length<=40)
})
