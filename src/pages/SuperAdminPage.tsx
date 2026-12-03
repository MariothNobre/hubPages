import {useEffect,useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import {Brand} from '../components/Brand'
import {WorkspaceLinks,WorkspaceFooter} from '../components/WorkspaceChrome'
import './super-admin.css'
import {GoldAdminPanel} from '../components/GoldAdminPanel'
import {AsaasSandboxPanel} from '../components/AsaasSandboxPanel'
import {AdminOverview} from '../components/admin/AdminOverview'
import {AdminCustomers} from '../components/admin/AdminCustomers'
import {AdminCustomerDetail} from '../components/admin/AdminCustomerDetail'
import {AdminAudit} from '../components/admin/AdminAudit'
import {adminGet} from '../lib/saas-admin'

const screens=[['visao','Visão geral','◧'],['clientes','Clientes','◉'],['gold','Plano Gold','★'],['auditoria','Auditoria','☰'],['asaas','Asaas Sandbox','⇄']] as const
type Screen=typeof screens[number][0]
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/

export function SuperAdminPage(){
 const [params,setParams]=useSearchParams()
 const [ready,setReady]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0)
 const requested=params.get('tela'),screen:Screen=screens.some(([id])=>id===requested)?requested as Screen:'visao'
 const account=params.get('conta'),detail=screen==='clientes'&&account&&uuid.test(account)?account:null
 useEffect(()=>{let active=true
  adminGet<{role:string}>('session').then(session=>{if(!active)return;if(session.role!=='super_admin')throw new Error('Este painel é exclusivo da administração HubPages.');setReady(true)}).catch(e=>{if(active)setError(e.message)})
  return()=>{active=false}},[])
 useEffect(()=>{window.scrollTo({top:0})},[screen,detail])
 const title=screens.find(([id])=>id===screen)?.[1]
 return <div className="studio saas-admin"><header><div className="studio-wordmark"><Brand/><span>ADMINISTRAÇÃO</span></div><WorkspaceLinks/></header>
  <div className="admin-shell">
   <aside className="admin-nav"><p className="section-kicker">SUPER ADMIN · DEV</p>
    <nav aria-label="Administração">{screens.map(([id,label,icon])=><button key={id} aria-current={screen===id?'page':undefined} disabled={!ready} onClick={()=>setParams({tela:id})}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav>
    <Link to="/studio">Ir para minhas páginas →</Link>
   </aside>
   <main className="admin-main" aria-label={title}>
    <div className="admin-topbar"><p>Dados reais do DEV · pagamentos simulados no Asaas Sandbox</p><button disabled={!ready} onClick={()=>setRefresh(n=>n+1)}>↻ Atualizar</button></div>
    {error&&<><p role="alert" className="form-error">{error}</p><Link to="/entrar">Entrar na minha conta</Link></>}
    {!ready&&!error&&<p role="status">Conferindo seu acesso…</p>}
    {ready&&screen==='visao'&&<AdminOverview refresh={refresh}/>}
    {ready&&screen==='clientes'&&(detail?<AdminCustomerDetail key={detail} accountId={detail} refresh={refresh}/>:<AdminCustomers refresh={refresh}/>)}
    {ready&&screen==='gold'&&<GoldAdminPanel key={refresh}/>}
    {ready&&screen==='auditoria'&&<AdminAudit refresh={refresh}/>}
    {ready&&screen==='asaas'&&<AsaasSandboxPanel key={refresh}/>}
   </main>
  </div><WorkspaceFooter/></div>
}
