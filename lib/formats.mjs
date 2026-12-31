import { strict as assert } from 'node:assert'
import { live } from './notice.mjs'
import { caption, dateRange } from '../chart.mjs'

export function csv(rows) {
  function cell(x) {
    let v = (Array.isArray(x)?x.join('; '):String(x??'')).replace(/[\r\n]+/g,' ')
    if (/^[\s\u0000-\u001f]*[=+@-]/u.test(v) || /^[\t\r\n]/.test(v)) v="'"+v
    return /[",]/.test(v)?'"'+v.replaceAll('"','""')+'"':v
  }
  return rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'
}
export function auditRows(text) {
  const lines=text.trimEnd().split(/\r?\n/).map(line=>{
    assert(/^"(?:[^"]|"")*"(?:,"(?:[^"]|"")*")*$/.test(line),'Quote every audit cell')
    return line.slice(1,-1).split('","').map(c=>c.replaceAll('""','"'))
  })
  const head=lines.shift()
  return lines.map(row=>{
    assert.equal(row.length,head.length)
    return Object.fromEntries(head.map((k,i)=>[k,row[i]]))
  })
}
export const fields=['country','id','service','mode','scope','cities','start_date','end_date','start_at','end_at',
  'timezone','status','previous_dates','summary','first_seen','checked_at','publisher','source_url','source_locator','source_check','reviewed_at']

const stamp=s=>new Date(s).toISOString().slice(0,19).replace(/[-:]/g,'')+'Z'
const day=s=>s.replaceAll('-','')
const escape=s=>s.replaceAll('\\','\\\\').replace(/\r?\n/g,'\\n').replace(/[,;]/g,'\\$&')
function fold(line) {
  let out='',length=0
  for(const c of line) {
    const n=Buffer.byteLength(c)
    if(length+n>75){out+='\r\n ';length=1}
    out+=c
    length+=n
  }
  return out
}
export function calendar(data,review) {
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Feivora//European transport strikes//EN','CALSCALE:GREGORIAN']
  if (data.strikes.some(r=>review.find(v=>v.id===r.id)?.weekly)) {
    lines.push('BEGIN:VTIMEZONE','TZID:Europe/Madrid','BEGIN:DAYLIGHT','DTSTART:19960331T020000',
      'TZOFFSETFROM:+0100','TZOFFSETTO:+0200','RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU','END:DAYLIGHT',
      'BEGIN:STANDARD','DTSTART:19961027T030000','TZOFFSETFROM:+0200','TZOFFSETTO:+0100',
      'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU','END:STANDARD','END:VTIMEZONE')
  }
  for(const r of data.strikes) {
    const weekly=review.find(v=>v.id===r.id)?.weekly
    const inactive=['suspended','cancelled','postponed'].includes(r.status)
    for(const hour of weekly?.hours??[null]) {
      lines.push('BEGIN:VEVENT','UID:'+r.id+(hour===null?'':'-'+hour)+'@esim.feivora.com','DTSTAMP:'+stamp(data.updated))
      if(weekly) {
        const at=h=>';TZID='+r.timezone+':'+day(r.start_date)+'T'+String(h).padStart(2,'0')+'0000'
        lines.push('DTSTART'+at(hour),'DTEND'+at(hour+1),'RRULE:FREQ=WEEKLY;BYDAY='+weekly.days.join(','))
      } else if(r.start_at && r.end_at) {
        lines.push('DTSTART:'+stamp(r.start_at),'DTEND:'+stamp(r.end_at))
      } else {
        const tomorrow=new Date(Date.parse(r.end_date??r.start_date)+86400000).toISOString().slice(0,10)
        lines.push('DTSTART;VALUE=DATE:'+day(r.start_date),'DTEND;VALUE=DATE:'+day(tomorrow))
      }
      const tag=inactive?'['+r.status+'] ':r.end_date?'':'[open-ended] '
      lines.push('SUMMARY:'+escape(tag+r.country+' · '+r.service+' strike'),
        'LOCATION:'+escape(r.scope),'DESCRIPTION:'+escape(r.status+' — '+r.summary+'\n'+r.source_url),
        'URL:'+r.source_url,'TRANSP:TRANSPARENT',
        'STATUS:'+(inactive?'CANCELLED':r.status==='announced'?'TENTATIVE':'CONFIRMED'),'END:VEVENT')
    }
  }
  return [...lines,'END:VCALENDAR',''].map(fold).join('\r\n')
}
// Latest official-notice check behind any strike, not the time the job ran.
export const lastChecked=data=>data.strikes.map(r=>r.checked_at).filter(Boolean).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1)
export function freshness(data,now) {
  const at=lastChecked(data)
  if(!at) return '> [!WARNING]\n> **This data may be out of date.** No check time is available. Use the official links.'
  const [y,m,d]=at.slice(0,10).split('-').map(Number)
  const day=d+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1]+' '+y
  const line='Last strike check: **'+day+', '+at.slice(11,16)+' UTC**'
  if(now-Date.parse(at)<=3*86400000) return line
  return '> [!WARNING]\n> **This data may be out of date.** No strike notice has been checked for more than three days. Use the official links.\n\n'+line
}
export function readme(template,data,now) {
  const days=r=>dateRange(r.start_date,r.end_date)
  const rows=data.strikes
  const next=rows.filter(r=>live(r.status) && r.end_date).slice(0,5)
  const countryNames=new Intl.DisplayNames(['en'],{type:'region',style:'short'})
  const place=r=>r.cities.length===1?r.cities[0]:countryNames.of(r.country)
  const count=rows.filter(r=>r.country==='IT').length
  const dates=rows.filter(r=>r.country==='IT'&&r.mode==='rail').map(r=>r.start_date)
  const replace=(s,k,v)=>{
    const start='<!-- '+k+' -->',end='<!-- /'+k+' -->'
    const a=s.indexOf(start),b=s.indexOf(end)
    assert(a>=0 && b>a,'Missing README markers')
    return s.slice(0,a+start.length)+'\n'+v+'\n'+s.slice(b)
  }
  const countries=[...new Set(rows.map(r=>r.country))].map(c=>countryNames.of(c)).sort()
  const header='**'+rows.length+' entries in '+countries.length+' countries** ('+countries.join(', ')+') as of '+data.updated.slice(0,10)+'. Collection started on 25 December 2026. **This is not a complete list.**'
  const shared=next.length && next.every(r=>r.status===next[0].status)
  const title=shared ? (next[0].status==='confirmed'?'Confirmed':'Announced')+' strikes' : 'Place and service | Status'
  const sample=next.length?['| Local dates | '+title+' |',shared?'| --- | --- |':'| --- | --- | --- |',
    ...next.map(r=>'| '+days(r)+' | ['+caption(r)+']('+r.source_url+') |'+(shared?'':' '+r.status+' |'))].join('\n'):'No dated action is currently listed.'
  const notes=next.length?['<details>','<summary>What changes on these services</summary>','',
    ...next.map(r=>'- **'+place(r)+' · '+r.service+'** — '+r.summary),'','</details>'].join('\n'):''
  let out=replace(template,'freshness',freshness(data,now))
  out=replace(out,'sample',sample)
  out=replace(out,'details',notes)
  out=replace(out,'snapshot',header)
  out=replace(out,'python-output','\x60\x60\x60text\n['+dates.map(d=>"'"+d+"'").join(', ')+']\n\x60\x60\x60')
  return replace(out,'js-output','\x60\x60\x60text\n'+count+'\n\x60\x60\x60')
}
