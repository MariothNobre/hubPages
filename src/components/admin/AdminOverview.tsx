import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {goldMoney} from '../../lib/gold-plan'
import {adminGet,dateOnly,validDate,dateTime,number,accessLabels,type Dashboard,type Metrics} from '../../lib/saas-admin'
import {DailyBars} from './DailyBars'

export function AdminOverview({refresh}:{refresh:number}){
 const [days,setDays]=useState(30),[metrics,setMetrics]=useState<Metrics>(),[dashboard,setDashboard]=useState<Dashboard>(),[error,setError]=useState('')
 useEffect(()=>{let active=true
  Promise.all([adminGet<Metrics>('admin/metrics?days='+days),adminGet<Dashboard>('admin/dashboard')]).then(([m,d])=>{if(active){setMetrics(m);setDashboard(d);setError('')}}).catch(e=>{if(active)setError(e.message)})
  return()=>{active=false}},[days,refresh])
 if(error)return <p role="alert" className="form-error">{error}</p>
 if(!metrics||!dashboard)return <p role="status">Carregando indicadores…</p>
 const f=metrics.funnel,series=(key:'signups'|'checkouts'|'payments'|'visits')=>metrics.series.map(p=>({day:p.day,value:p[key]}))
 const conversion=f.checkouts?Math.round(f.active/Math.max(1,f.checkouts)*100):0
 return <div className="admin-stack">
  <div className="admin-toolbar"><h2>Visão geral</h2><label>Período<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option></select></label></div>
  <section className="admin-kpis" aria-label="Indicadores principais">
   <article><span>Clientes</span><strong>{number(f.customers)}</strong><small>{f.suspended?`${number(f.suspended)} suspenso(s)`:'nenhum suspenso'}</small></article>
   <article><span>Gold ativo</span><strong>{number(f.active)}</strong><small>{number(f.pending)} aguardando · {number(f.expired)} vencido(s) · {number(f.exempt)} isento(s)</small></article>
   <article><span>Receita anual recorrente</span><strong>{goldMoney(f.annualCents)}</strong><small>≈ {goldMoney(f.monthlyCents)}/mês · simulada no Sandbox</small></article>
   <article><span>Páginas no ar</span><strong>{number(metrics.pages.live)}</strong><small>{number(metrics.pages.published)} publicação(ões) no período</small></article>
  </section>
  <section className="admin-panel"><h3>Funil do Plano Gold</h3><ol className="admin-funnel">
   <li><span>Cadastros</span><strong>{number(f.customers-f.exempt)}</strong></li>
   <li><span>Checkout iniciado</span><strong>{number(f.checkouts)}</strong></li>
   <li><span>Pagamento ativo</span><strong>{number(f.active)}</strong><small>{conversion}% de quem iniciou o checkout</small></li>
  </ol><p className="admin-caption">Isentos (SuperAdmin, contas anteriores e cortesias) ficam fora do funil.</p></section>
  <section className="admin-charts" aria-label="Evolução diária">
   <DailyBars title="Cadastros" points={series('signups')}/><DailyBars title="Checkouts iniciados" points={series('checkouts')}/>
   <DailyBars title="Pagamentos confirmados" points={series('payments')}/><DailyBars title="Visitas às páginas" points={series('visits')}/>
  </section>
  <div className="admin-columns">
   <section className="admin-panel"><h3>Vencimentos nos próximos 30 dias</h3>{metrics.expiring.length?<ul className="admin-list">{metrics.expiring.map(e=><li key={e.accountId}><Link to={`?tela=clientes&conta=${e.accountId}`}>{e.name}</Link><span>{e.email}</span><span>{accessLabels[e.access]} até {e.access==='active'?validDate(e.until):dateOnly(e.until)}</span></li>)}</ul>:<p>Nenhum acesso vence nos próximos 30 dias.</p>}</section>
   <section className="admin-panel"><h3>Cobranças com atenção</h3>{metrics.problems.length?<ul className="admin-list">{metrics.problems.map(p=><li key={p.accountId+p.state}><Link to={`?tela=clientes&conta=${p.accountId}`}>{p.email}</Link><span className="admin-badge is-warning">⚠ {p.state}</span><span>{goldMoney(p.amountCents)} · {dateTime(p.updatedAt)}</span></li>)}</ul>:<p>Nenhum estorno, contestação ou divergência.</p>}</section>
  </div>
  <div className="admin-columns">
   <section className="admin-panel"><h3>Páginas mais visitadas</h3>{metrics.pages.top.length?<ol className="admin-list">{metrics.pages.top.map(p=><li key={p.id}><strong>{p.name}</strong><span>{p.email||'Administração'}</span><span>{number(p.visits)} visita(s){p.publicUrl&&<> · <a href={p.publicUrl} target="_blank" rel="noopener noreferrer">abrir ↗</a></>}</span></li>)}</ol>:<p>Sem visitas no período.</p>}</section>
   <section className="admin-panel"><h3>Sistema</h3><ul className="admin-list">
    <li><strong>Avisos do Asaas</strong><span>{metrics.webhooks?`${number(metrics.webhooks.pending)} pendente(s) · ${number(metrics.webhooks.retrying)} em nova tentativa`:'Sem fila configurada'}</span><span>Último recebido: {dateTime(metrics.webhooks?.lastReceivedAt)}</span></li>
    <li><strong>Base</strong><span>{number(dashboard.pages)} páginas armazenadas · {number(dashboard.verifiedDomains)} domínio(s) verificado(s)</span><span>{number(dashboard.recordedAccesses)} acessos registrados no total</span></li>
    <li><strong>Processo da aplicação</strong><span>{(dashboard.infrastructure.rssBytes/1024/1024).toFixed(1)} MB de memória</span><span>Métricas da VPS ainda não conectadas</span></li>
   </ul></section>
  </div>
 </div>
}
