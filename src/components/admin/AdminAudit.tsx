import {useEffect,useState} from 'react'
import {adminGet,actionLabel,auditFilters,dateTime,shortId,type AuditEvent,type AuditPage} from '../../lib/saas-admin'

const fetchPage=(action:string,before?:string)=>adminGet<AuditPage>('admin/audit?'+new URLSearchParams({limit:'50',...(action?{action}:{}),...(before?{before}:{})}))
export function AdminAudit({refresh}:{refresh:number}){
 const [action,setAction]=useState(''),[events,setEvents]=useState<AuditEvent[]>([]),[next,setNext]=useState<string|null>(null),[error,setError]=useState(''),[loadedKey,setLoadedKey]=useState(''),[more,setMore]=useState(false)
 const key=action+'#'+refresh,loading=loadedKey!==key
 useEffect(()=>{let active=true
  fetchPage(action).then(page=>{if(active){setEvents(page.events);setNext(page.next);setError('')}}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoadedKey(key)})
  return()=>{active=false}},[action,key])
 async function loadMore(){
  if(!next)return;setMore(true)
  try{const page=await fetchPage(action,next);setEvents(current=>[...current,...page.events]);setNext(page.next)}
  catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar a auditoria.')}
  finally{setMore(false)}
 }
 return <div className="admin-stack">
  <div className="admin-toolbar"><h2>Auditoria</h2><label>Mostrar<select value={action} onChange={e=>setAction(e.target.value)}>{auditFilters.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></div>
  <p className="admin-caption">Registros somente de acréscimo: não podem ser editados nem apagados. Senhas e tokens nunca são gravados.</p>
  {error&&<p role="alert" className="form-error">{error}</p>}
  <div className="admin-table" aria-busy={loading}><table><thead><tr><th>Quando</th><th>Ação</th><th>Quem</th><th>Sobre</th><th>Motivo / detalhe</th></tr></thead><tbody>
   {events.map(e=><tr key={e.id} className={e.outcome==='denied'?'is-denied':''}>
    <td>{dateTime(e.createdAt)}</td>
    <td><strong>{actionLabel(e.action)}</strong>{e.outcome==='denied'&&<span className="admin-badge is-critical">⛔ Negado</span>}<small><code>{e.action}</code></small></td>
    <td>{e.actorLabel||shortId(e.actor)}</td>
    <td>{e.targetLabel||shortId(e.target)}</td>
    <td>{e.detail||'—'}</td>
   </tr>)}
  </tbody></table>{!loading&&!events.length&&<p className="admin-empty">Nenhum evento para esse filtro.</p>}</div>
  {next&&<button className="admin-more" disabled={more} onClick={()=>void loadMore()}>{more?'Carregando…':'Carregar mais'}</button>}
 </div>
}
