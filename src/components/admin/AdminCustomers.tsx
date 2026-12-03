import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {adminGet,accessText,dateTime,number,accessLabels,type AccessState,type CustomerList} from '../../lib/saas-admin'

const pageSize=25
export function AdminCustomers({refresh}:{refresh:number}){
 const [query,setQuery]=useState(''),[search,setSearch]=useState(''),[access,setAccess]=useState(''),[status,setStatus]=useState(''),[sort,setSort]=useState('recent'),[offset,setOffset]=useState(0)
 const [data,setData]=useState<CustomerList>(),[error,setError]=useState(''),[loadedKey,setLoadedKey]=useState('')
 useEffect(()=>{const timer=setTimeout(()=>{setSearch(query.trim());setOffset(0)},300);return()=>clearTimeout(timer)},[query])
 const params=new URLSearchParams({limit:String(pageSize),offset:String(offset),sort,...(search?{q:search}:{}),...(access?{access}:{}),...(status?{status}:{})}).toString(),key=params+'#'+refresh,loading=loadedKey!==key
 useEffect(()=>{let active=true
  adminGet<CustomerList>('admin/customers?'+params).then(d=>{if(active){setData(d);setError('')}}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoadedKey(key)})
  return()=>{active=false}},[params,key])
 const filter=(set:(v:string)=>void)=>(e:{target:{value:string}})=>{set(e.target.value);setOffset(0)}
 return <div className="admin-stack">
  <div className="admin-toolbar"><h2>Clientes</h2>{data&&<p>{number(data.total)} resultado(s)</p>}</div>
  {data&&<div className="admin-chips" role="group" aria-label="Filtrar por acesso">
   <button aria-pressed={access===''} onClick={()=>{setAccess('');setOffset(0)}}>Todos</button>
   {(Object.keys(accessLabels) as AccessState[]).map(k=><button key={k} aria-pressed={access===k} onClick={()=>{setAccess(k);setOffset(0)}}>{accessLabels[k]} <span>{number(data.summary[k])}</span></button>)}
  </div>}
  <div className="admin-filters">
   <label>Buscar<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nome ou e-mail"/></label>
   <label>Situação da conta<select value={status} onChange={filter(setStatus)}><option value="">Todas</option><option value="active">Ativas</option><option value="suspended">Suspensas</option></select></label>
   <label>Ordenar<select value={sort} onChange={filter(setSort)}><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option><option value="name">Nome (A–Z)</option></select></label>
  </div>
  {error&&<p role="alert" className="form-error">{error}</p>}
  <div className="admin-table" aria-busy={loading}><table>
   <thead><tr><th>Cliente</th><th>Acesso</th><th>Páginas</th><th>Sessões</th><th>Cadastro</th><th><span className="visually-hidden">Abrir</span></th></tr></thead>
   <tbody>{data?.customers.map(c=><tr key={c.accountId}>
    <td><strong>{c.name}</strong><small>{c.email}</small>{c.status==='suspended'&&<span className="admin-badge is-critical">⛔ Suspensa</span>}{c.role==='super_admin'&&<span className="admin-badge">SuperAdmin</span>}</td>
    <td><span className={'admin-access is-'+c.access}>{accessText(c)}</span>{c.paymentStatus&&c.access!=='active'&&<small>Cobrança: {c.paymentStatus}</small>}</td>
    <td>{number(c.pages)}<small>{number(c.livePages)} no ar</small></td>
    <td>{number(c.activeSessions)}<small>{c.lastSessionAt?'última '+dateTime(c.lastSessionAt):'sem sessão'}</small></td>
    <td>{dateTime(c.createdAt)}</td>
    <td><Link className="admin-open" to={`?tela=clientes&conta=${c.accountId}`}>Abrir ficha →</Link></td>
   </tr>)}</tbody>
  </table>{data&&!data.customers.length&&<p className="admin-empty">Nenhum cliente encontrado com esses filtros.</p>}</div>
  {data&&data.total>pageSize&&<nav className="admin-pager" aria-label="Paginação">
   <button disabled={offset===0||loading} onClick={()=>setOffset(Math.max(0,offset-pageSize))}>← Anteriores</button>
   <span>{number(offset+1)}–{number(Math.min(offset+pageSize,data.total))} de {number(data.total)}</span>
   <button disabled={offset+pageSize>=data.total||loading} onClick={()=>setOffset(offset+pageSize)}>Próximos →</button>
  </nav>}
 </div>
}
