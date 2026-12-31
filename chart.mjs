import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { live } from './lib/notice.mjs'

// A calendar day is one position, irrespective of the length of a local DST day.
const DAY=86400000
const day=iso=>Date.parse(iso.slice(0,10))/DAY
const months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const label=(n,year=false)=>{
  const d=new Date(n*DAY)
  return d.getUTCDate()+' '+months[d.getUTCMonth()]+(year?' '+d.getUTCFullYear():'')
}
export function dateRange(from,to) {
  const a=day(from),b=day(to)
  if(a===b) return label(a)
  return (from.slice(0,7)===to.slice(0,7)?Number(from.slice(8)):label(a))+'–'+label(b)
}

const countries={GB:'UK',IT:'Italy',PT:'Portugal',FR:'France',ES:'Spain'}
const services={
  'London Underground':'TfL Tube','TransPennine Express':'TransPennine',
  'Comboios de Portugal':'CP','Metropolitano de Lisboa':'Metro',
  'Local public transport':'Local transit','Air transport sector':'Aviation',
  'Ryanair and Groundlink':'Ryanair / Groundlink'
}
export function caption(r) {
  const place=r.cities.length===1?r.cities[0]:countries[r.country]??r.country
  const service=r.scope==='Veneto' && r.service==='RFI'?'RFI Veneto':services[r.service]??r.service
  return place+' · '+service
}
function headline(rows) {
  if(!rows.length) return 'No dated strikes listed'
  const paused=rows.filter(r=>r.status==='suspended')
  if(paused.length===2 && paused.every(r=>r.service==='London Underground'))
    return 'Two London Tube strikes suspended'
  const end=Math.max(...rows.map(r=>day(r.end_date)))
  return 'Strike dates listed through '+label(end)
}

const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const paper='#faf9f5',ink='#192e38',muted='#465a62',blue='#15536c',rust='#a34025',line='#ccd3d2'
const rect=(x,y,w,h,fill,attrs='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${attrs}/>`
const text=(x,y,s,size=54,color=ink,weight=400,anchor='start',attrs='')=>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}"${attrs}>${escape(s)}</text>`
function mark(x,y,w,paused) {
  if(!paused) return rect(x,y-20,w,40,blue)
  return rect(x+2,y-18,w-4,36,'none',` stroke="${rust}" stroke-width="5"`)+
    `<path d="M${x-8} ${y+26}L${x+w+8} ${y-26}" stroke="${rust}" stroke-width="6"/>`
}

export function chart(data) {
  // Start today and finish on a Sunday, with eight complete Monday–Sunday weeks.
  const first=day(data.updated)
  const days=56+(8-new Date(first*DAY).getUTCDay())%7
  const last=first+days-1
  const rows=data.strikes.filter(r=>r.start_date && r.end_date &&
    (live(r.status)||r.status==='suspended') && day(r.start_date)<=last && day(r.end_date)>=first)
  const title=headline(rows),period=label(first,true)+' – '+label(last,true)
  const left=610,right=1556,top=360,step=78,bottom=top+step*rows.length,height=bottom+108
  const x=d=>left+Math.round((d-first)*(right-left)/days)
  const out=[
    `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="${height}" viewBox="0 0 1600 ${height}" role="img" aria-labelledby="title desc" font-family="Liberation Sans, Arial, Helvetica, sans-serif">`,
    `<title id="title">${title}</title>`,
    `<desc id="desc">European transport strikes, ${period}. Each row shows local dates. Filled bars are scheduled. Crossed outlines are suspended. Strikes without an end date are omitted.</desc>`,
    rect(0,0,1600,height,paper),rect(44,40,72,12,rust),
    text(138,64,'TRANSPORT STRIKES',48,ink,700),
    text(right,64,period,51,muted,400,'end'),
    text(40,170,title,85,ink,700,'start',' letter-spacing="-2"'),
    mark(46,235,65,false),text(139,253,'Scheduled',54,blue),
    mark(508,235,65,true),text(602,253,'Suspended',54,rust),
    text(right,253,'Local dates',51,muted,400,'end'),
    rect(44,288,right-44,3,ink),text(44,342,'Place and service',50,muted,700)
  ]
  // Keep the labels centred on familiar calendar dates, away from the right margin.
  for(let d=first;d<=last;d++) {
    const n=new Date(d*DAY).getUTCDate()
    if(n!==1 && n!==15) continue
    const tick=Math.round((x(d)+x(d+1))/2)
    if(tick>right-84) continue
    out.push(text(tick,342,label(d),50,muted,400,'middle'))
    out.push(rect(tick-1,top,2,bottom-top,n===1?'#adbabf':line))
  }
  for(const [i,r] of rows.entries()) {
    const y=top+step*i+step/2
    const a=x(Math.max(first,day(r.start_date))),b=x(Math.min(last,day(r.end_date))+1)
    const paused=r.status==='suspended',name=caption(r)
    const dates=dateRange(r.start_date,r.end_date)
    // Put the dates on the side with more room. Edge bars show just the days in view.
    const before=a-left>right-b
    out.push(`<g data-id="${escape(r.id)}" data-status="${r.status}">`,
      `<title>${escape(r.service)} · ${escape(r.scope)} · ${r.start_date} to ${r.end_date} · ${r.status}</title>`,
      rect(44,y-step/2,right-44,2,line),
      text(44,y+19,name,55,ink,400,'start',name.length>21?' textLength="535" lengthAdjust="spacingAndGlyphs"':''),
      mark(a,y,b-a,paused),
      text(before?a-25:b+25,y+19,dates,54,paused?rust:blue,700,before?'end':'start',
        ` stroke="${paper}" stroke-width="10" paint-order="stroke"`),'</g>')
  }
  out.push(rect(44,bottom,right-44,3,ink),
    text(44,bottom+70,'Strikes without an end date are omitted.',50,muted),
    text(right,bottom+70,'Feivora eSIM',50,ink,700,'end'),'</svg>')
  return out.join('\n')+'\n'
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  writeFileSync(new URL('chart.svg',import.meta.url),chart(JSON.parse(readFileSync(new URL('data/strikes.json',import.meta.url)))))
