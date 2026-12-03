import {useEffect,useState,type FormEvent} from 'react'
import {Link} from 'react-router-dom'
import {goldMoney} from '../../lib/gold-plan'
import {adminGet,adminPost,accessText,actionLabel,dateOnly,validDate,dateTime,exemptionLabels,number,type AdminAction,type CustomerDetail,type CustomerPage} from '../../lib/saas-admin'

type Pending={kind:AdminAction}|{kind:'unpublish';page:CustomerPage}
const titles:Record<Pending['kind'],string>={suspend:'Suspender conta','reactivate':'Reativar conta','end-sessions':'Encerrar sessões','grant':'Conceder cortesia de acesso','revoke-grant':'Revogar cortesia','sync-gold':'Reconsultar cobrança no Asaas','unpublish':'Retirar página do ar'}
const effects:Record<Pending['kind'],string>={
 suspend:'O cliente é desconectado e não consegue entrar até ser reativado. As páginas publicadas continuam no ar; use “Retirar do ar” se for preciso.',
 reactivate:'O cliente volta a poder entrar com a senha atual.',
 'end-sessions':'Todas as sessões abertas do cliente são encerradas. A conta continua ativa.',
 grant:'O cliente acessa o Studio sem cobrança até a data escolhida (ou sem prazo). Não altera nenhuma cobrança no Asaas.',
 'revoke-grant':'Remove a cortesia. O acesso volta a depender do pagamento Gold.',
 'sync-gold':'Consulta a assinatura no Asaas Sandbox e atualiza o estado do pagamento.',
 unpublish:'A versão pública deixa de abrir. O rascunho é preservado e o cliente pode publicar de novo.',
}

export function AdminCustomerDetail({accountId,refresh}:{accountId:string;refresh:number}){
 const [data,setData]=useState<CustomerDetail>(),[error,setError]=useState(''),[pending,setPending]=useState<Pending|null>(null)
 const [reason,setReason]=useState(''),[password,setPassword]=useState(''),[until,setUntil]=useState(''),[busy,setBusy]=useState(false),[actionError,setActionError]=useState(''),[notice,setNotice]=useState(''),[tomorrow]=useState(()=>new Date(Date.now()+86400000).toISOString().slice(0,10))
 useEffect(()=>{let active=true;adminGet<CustomerDetail>('admin/customers/'+accountId).then(d=>{if(active){setData(d);setError('')}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[accountId,refresh])
 function open(next:Pending){setPending(next);setReason('');setPassword('');setUntil('');setActionError('');setNotice('')}
 async function submit(event:FormEvent){
  event.preventDefault();if(!pending)return
  setBusy(true);setActionError('')
  try{
   const path=pending.kind==='unpublish'?`admin/customers/${accountId}/pages/${pending.page.id}/unpublish`:`admin/customers/${accountId}/${pending.kind}`
   setData(await adminPost<CustomerDetail>(path,{currentPassword:password,...(pending.kind==='sync-gold'?{}:{reason}),...(pending.kind==='grant'?{until:until||null}:{})}))
   setNotice(titles[pending.kind]+': concluído e registrado na auditoria.');setPending(null)
  }catch(e){setActionError(e instanceof Error?e.message:'Não foi possível concluir.')}
  finally{setPassword('');setBusy(false)}
 }
 if(error)return <div className="admin-stack"><Link to="?tela=clientes">← Voltar para clientes</Link><p role="alert" className="form-error">{error}</p></div>
 if(!data)return <p role="status">Carregando ficha…</p>
 const c=data.customer,courtesy=data.grant?.reason==='admin_courtesy',protectedAccount=c.role==='super_admin'
 const live=data.pages.filter(p=>p.status==='published'&&!p.trashed)
 return <div className="admin-stack">
  <Link to="?tela=clientes">← Voltar para clientes</Link>
  <header className="admin-customer-head">
   <div><h2>{c.name}</h2><p>{c.email}</p>
    <p className="admin-tags"><span className={'admin-access is-'+c.access}>{accessText(c)}</span>{c.status==='suspended'?<span className="admin-badge is-critical">⛔ Suspensa desde {dateTime(c.suspendedAt)}</span>:<span className="admin-badge is-good">✓ Conta ativa</span>}{protectedAccount&&<span className="admin-badge">SuperAdmin</span>}</p></div>
   <dl className="admin-facts"><div><dt>Cadastro</dt><dd>{dateTime(c.createdAt)}</dd></div><div><dt>Sessões ativas</dt><dd>{number(c.activeSessions)}</dd></div><div><dt>Último login</dt><dd>{dateTime(c.lastSessionAt)}</dd></div><div><dt>Páginas</dt><dd>{number(c.pages)} · {number(c.livePages)} no ar</dd></div></dl>
  </header>
  {notice&&<p role="status" className="asaas-success">{notice}</p>}
  <section className="admin-panel"><h3>Ações administrativas</h3>
   <p className="admin-caption">Cada ação pede sua senha atual e um motivo, e fica registrada na auditoria.</p>
   <div className="admin-actions">
    {c.status==='active'?<button disabled={protectedAccount} onClick={()=>open({kind:'suspend'})}>Suspender conta</button>:<button onClick={()=>open({kind:'reactivate'})}>Reativar conta</button>}
    <button disabled={!c.activeSessions} onClick={()=>open({kind:'end-sessions'})}>Encerrar sessões</button>
    {(!data.grant||courtesy)&&!protectedAccount&&<button onClick={()=>open({kind:'grant'})}>{courtesy?'Alterar cortesia':'Conceder cortesia'}</button>}
    {courtesy&&<button onClick={()=>open({kind:'revoke-grant'})}>Revogar cortesia</button>}
    {data.order?.phase==='ready'&&<button onClick={()=>open({kind:'sync-gold'})}>Reconsultar cobrança</button>}
   </div>
   {pending&&<form className="admin-action-form" onSubmit={e=>void submit(e)}>
    <h4>{titles[pending.kind]}{pending.kind==='unpublish'&&<> · {pending.page.name}</>}</h4><p>{effects[pending.kind]}</p>
    {pending.kind==='grant'&&<label>Válida até (opcional)<input type="date" value={until} onChange={e=>setUntil(e.target.value)} min={tomorrow}/><small>Deixe em branco para uma cortesia sem prazo.</small></label>}
    {pending.kind!=='sync-gold'&&<label>Motivo<textarea required minLength={5} maxLength={240} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Ex.: pedido do cliente por e-mail em 03/12"/></label>}
    <label>Sua senha atual da HubPages<input type="password" required maxLength={200} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
    {actionError&&<p role="alert" className="form-error">{actionError}</p>}
    <div className="admin-actions"><button type="submit" className={['suspend','unpublish','revoke-grant'].includes(pending.kind)?'is-danger':''} disabled={busy||!password}>{busy?'Aplicando…':'Confirmar'}</button><button type="button" onClick={()=>setPending(null)}>Cancelar</button></div>
   </form>}
  </section>
  <div className="admin-columns">
   <section className="admin-panel"><h3>Plano Gold</h3><dl className="admin-facts is-stacked">
    <div><dt>Acesso</dt><dd>{accessText(c)}</dd></div>
    {data.grant&&<div><dt>Isenção</dt><dd>{exemptionLabels[data.grant.reason]||data.grant.reason} · desde {dateOnly(data.grant.grantedAt)}{data.grant.expiresAt?' · até '+dateOnly(data.grant.expiresAt):''}{data.grant.note?<small>Motivo: {data.grant.note}</small>:null}</dd></div>}
    <div><dt>Pedido</dt><dd>{data.order?`${goldMoney(data.order.amountCents)}/ano · versão ${data.order.planVersion} do preço · aceito em ${dateTime(data.order.acceptedAt)}`:'Nenhum checkout iniciado'}</dd></div>
    {data.order&&<div><dt>Cobrança</dt><dd>{data.order.paymentStatus||'Aguardando pagamento'} · etapa “{data.order.phase}”</dd></div>}
   </dl>
   {data.payments.length>0&&<div className="admin-table is-compact"><table><thead><tr><th>Pagamento</th><th>Estado</th><th>Valor</th><th>Válido até</th></tr></thead><tbody>{data.payments.map(p=><tr key={p.id}><td><code>{p.id}</code></td><td>{p.state}</td><td>{goldMoney(p.amountCents)}</td><td>{validDate(p.validUntil)}</td></tr>)}</tbody></table></div>}
   </section>
   <section className="admin-panel"><h3>Domínios próprios</h3>{data.domains.length?<ul className="admin-list">{data.domains.map(d=><li key={d.hostname}><strong>{d.hostname}</strong><span>{d.verified?'✓ Verificado':'Pendente de verificação'}{d.enabled?' · ativo':''}</span><span>Última conferência: {dateTime(d.checkedAt)}</span></li>)}</ul>:<p>Nenhum domínio conectado.</p>}</section>
  </div>
  <section className="admin-panel"><h3>Páginas</h3>{data.pages.length?<div className="admin-table"><table><thead><tr><th>Página</th><th>Situação</th><th>Visitas</th><th>Atualizada</th><th><span className="visually-hidden">Ações</span></th></tr></thead><tbody>
   {data.pages.map(p=><tr key={p.id}><td><strong>{p.name}</strong>{p.publicUrl&&p.status==='published'&&!p.trashed&&<small><a href={p.publicUrl} target="_blank" rel="noopener noreferrer">{p.publicUrl} ↗</a></small>}</td>
    <td>{p.trashed?'Na lixeira':p.status==='published'?'No ar':'Rascunho'}<small>{p.origin==='imported'?'Importada':'Modelo'}</small></td><td>{number(p.visits)}</td><td>{dateTime(p.updatedAt)}</td>
    <td>{live.includes(p)&&<button className="is-danger" onClick={()=>open({kind:'unpublish',page:p})}>Retirar do ar</button>}</td></tr>)}
  </tbody></table></div>:<p>Este cliente ainda não criou páginas.</p>}</section>
  <section className="admin-panel"><h3>Histórico</h3>{data.events.length?<ol className="admin-timeline">{data.events.map(e=><li key={e.id}><time>{dateTime(e.createdAt)}</time><strong>{actionLabel(e.action)}</strong><span>por {e.actorLabel||e.actor}{e.outcome==='denied'?' · negado':''}</span>{e.detail&&<small>{e.detail}</small>}</li>)}</ol>:<p>Sem eventos registrados.</p>}</section>
 </div>
}
