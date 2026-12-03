import {useState} from 'react'
import {number} from '../../lib/saas-admin'

// Single-series daily bars: one hue, no legend (the title names the series),
// per-bar hover/focus tooltip and a table view for screen readers.
export function DailyBars({title,points}:{title:string;points:{day:string;value:number}[]}){
 const [active,setActive]=useState<number|null>(null)
 const max=Math.max(1,...points.map(p=>p.value)),total=points.reduce((sum,p)=>sum+p.value,0)
 const width=600,height=120,gap=2,bar=Math.max(2,width/points.length-gap)
 const label=(day:string)=>new Date(day+'T12:00:00Z').toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',timeZone:'UTC'})
 const current=active===null?null:points[active]
 return <figure className="admin-bars">
  <figcaption><span>{title}</span><strong>{number(total)}</strong></figcaption>
  <div className="admin-bars-plot">
   <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${title}: ${number(total)} no período`} onMouseLeave={()=>setActive(null)}>
    <line x1="0" x2={width} y1={height-0.5} y2={height-0.5} className="admin-bars-base"/>
    {points.map((p,i)=>{const h=p.value?Math.max(3,(p.value/max)*(height-8)):0,x=i*(bar+gap)
     return <g key={p.day} onMouseEnter={()=>setActive(i)}>
      <rect x={x} y={0} width={bar+gap} height={height} fill="transparent"/>
      {h>0&&<path className={active===i?'is-active':''} d={`M${x},${height} V${height-h+Math.min(4,h/2)} Q${x},${height-h} ${x+Math.min(4,bar/2)},${height-h} H${x+bar-Math.min(4,bar/2)} Q${x+bar},${height-h} ${x+bar},${height-h+Math.min(4,h/2)} V${height} Z`}/>}
     </g>})}
   </svg>
   <p className="admin-bars-tip" aria-live="polite">{current?`${label(current.day)} · ${number(current.value)}`:`${label(points[0]?.day||'2026-01-01')} – ${label(points.at(-1)?.day||'2026-01-01')}`}</p>
  </div>
  <details><summary>Ver tabela</summary><table><thead><tr><th>Dia</th><th>{title}</th></tr></thead><tbody>{points.filter(p=>p.value).map(p=><tr key={p.day}><td>{label(p.day)}</td><td>{number(p.value)}</td></tr>)}</tbody></table>{!total&&<p>Nenhum registro no período.</p>}</details>
 </figure>
}
