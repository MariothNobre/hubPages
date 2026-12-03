import {randomUUID} from 'node:crypto'
import pg from 'pg'
import {authorityError} from './saas-authority.mjs'

// DEV-only SuperAdmin customer management and business metrics.
// Authority is decided by saas-authority before any call reaches this module.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const accessStates=['pending','active','expired','exempt']
const zone="'America/Sao_Paulo'"
export const actionReasons=['suspend','reactivate','end-sessions','grant','revoke-grant','unpublish']

export function adminReason(value){
 if(typeof value!=='string')throw authorityError(422,'Informe o motivo da ação.')
 const text=value.replace(/\s+/g,' ').trim()
 if(text.length<5||text.length>240)throw authorityError(422,'Descreva o motivo com 5 a 240 caracteres.')
 return text
}
export function courtesyUntil(value,now=new Date()){
 if(value===null||value===undefined||value==='')return null
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw authorityError(422,'Informe uma data válida para a cortesia.')
 const noon=new Date(value+'T12:00:00.000Z')
 if(!Number.isFinite(noon.getTime())||noon.toISOString().slice(0,10)!==value)throw authorityError(422,'Informe uma data válida para a cortesia.')
 // The courtesy lasts until the end of that day in Brasília.
 const date=new Date(value+'T23:59:59.000-03:00')
 const max=new Date(now);max.setUTCFullYear(max.getUTCFullYear()+5)
 if(date<=now||date>max)throw authorityError(422,'A cortesia deve terminar no futuro e em até 5 anos.')
 return date.toISOString()
}

export async function createSaasAdmin({connectionString}){
 if(!connectionString)throw new Error('SaaS admin requires isolated PostgreSQL')
 const pool=new pg.Pool({connectionString,max:2,connectionTimeoutMillis:5000})
 const exists=async table=>(await pool.query('SELECT to_regclass($1) IS NOT NULL AS ok',[table])).rows[0].ok
 const transaction=async work=>{const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(702075,14)');const result=await work(c);await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 const audit=(c,actor,action,target,detail=null)=>c.query("INSERT INTO hubpages_saas_audit(id,actor,action,target,outcome,detail) VALUES($1,$2,$3,$4,'allowed',$5)",[randomUUID(),actor,action,target,detail])
 const access=`CASE WHEN r.role='super_admin' THEN 'exempt'
  WHEN g.account_id IS NOT NULL AND (g.expires_at IS NULL OR g.expires_at>now()) THEN 'exempt'
  WHEN paid.until>now() THEN 'active' WHEN paid.until IS NOT NULL THEN 'expired' ELSE 'pending' END`
 const base=async()=>{
  const pages=await exists('hubpages_studio_pages')
  return `WITH paid AS (SELECT account_id,max(valid_until) AS until FROM hubpages_gold_payments WHERE state IN ('CONFIRMED','RECEIVED') GROUP BY account_id),
  pagecount AS (${pages?`SELECT o.account_id,count(*) FILTER (WHERE COALESCE(p.extra->>'trashedAt','')='')::int AS pages,
   count(*) FILTER (WHERE p.editorial_status='published' AND COALESCE(p.extra->>'trashedAt','')='')::int AS live
   FROM hubpages_studio_pages p JOIN hubpages_page_owners o ON o.id=p.owner_id WHERE o.account_id IS NOT NULL GROUP BY o.account_id`:'SELECT NULL::uuid AS account_id,0 AS pages,0 AS live WHERE false'}),
  sessions AS (SELECT u.account_id,count(*) FILTER (WHERE s.expires_at>now())::int AS active,max(s.created_at) AS last FROM hubpages_customer_sessions s JOIN hubpages_users u ON u.id=s.user_id GROUP BY u.account_id),
  base AS (SELECT DISTINCT ON (a.id) u.id AS "userId",a.id AS "accountId",u.name,u.email,a.status,a.suspended_at AS "suspendedAt",a.created_at AS "createdAt",
   COALESCE(r.role,'customer') AS role,${access} AS access,
   CASE WHEN r.role='super_admin' THEN 'super_admin' WHEN g.account_id IS NOT NULL AND (g.expires_at IS NULL OR g.expires_at>now()) THEN g.reason END AS exemption,
   g.expires_at AS "exemptionUntil",paid.until AS "paidUntil",o.payment_status AS "paymentStatus",o.amount_cents AS "amountCents",
   COALESCE(pc.pages,0) AS pages,COALESCE(pc.live,0) AS "livePages",COALESCE(se.active,0) AS "activeSessions",se.last AS "lastSessionAt"
   FROM hubpages_accounts a JOIN hubpages_users u ON u.account_id=a.id LEFT JOIN hubpages_saas_roles r ON r.subject=u.id::text
   LEFT JOIN hubpages_gold_grants g ON g.account_id=a.id LEFT JOIN paid ON paid.account_id=a.id LEFT JOIN hubpages_gold_orders o ON o.account_id=a.id
   LEFT JOIN pagecount pc ON pc.account_id=a.id LEFT JOIN sessions se ON se.account_id=a.id ORDER BY a.id,u.created_at,u.id)`
 }
 const customers=async params=>{
  const q=typeof params.q==='string'?params.q.trim().slice(0,120):''
  const accessFilter=accessStates.includes(params.access)?params.access:null
  const status=['active','suspended'].includes(params.status)?params.status:null
  const order={recent:'"createdAt" DESC',oldest:'"createdAt" ASC',name:'lower(name) ASC'}[params.sort]||'"createdAt" DESC'
  const limit=Math.min(Math.max(Number.parseInt(params.limit,10)||25,1),100),offset=Math.min(Math.max(Number.parseInt(params.offset,10)||0,0),100000)
  const pattern='%'+q.replace(/[\\%_]/g,m=>'\\'+m)+'%'
  const where=`($1='' OR name ILIKE $2 OR email ILIKE $2) AND ($3::text IS NULL OR access=$3) AND ($4::text IS NULL OR status=$4)`
  const sql=await base()
  const rows=(await pool.query(`${sql} SELECT *,count(*) OVER()::int AS total FROM base WHERE ${where} ORDER BY ${order},"accountId" LIMIT $5 OFFSET $6`,[q,pattern,accessFilter,status,limit,offset])).rows
  const summary=(await pool.query(`${sql} SELECT access,count(*)::int AS n FROM base GROUP BY access`)).rows
  return {customers:rows.map(({total:_total,...row})=>row),total:rows[0]?.total??(offset?(await pool.query(`${sql} SELECT count(*)::int AS n FROM base WHERE ${where}`,[q,pattern,accessFilter,status])).rows[0].n:0),limit,offset,
   summary:Object.fromEntries(accessStates.map(state=>[state,summary.find(s=>s.access===state)?.n??0]))}
 }
 const accountId=value=>{if(typeof value!=='string'||!uuid.test(value))throw authorityError(422,'Conta inválida.');return value}
 const customer=async id=>{
  accountId(id)
  const row=(await pool.query(`${await base()} SELECT * FROM base WHERE "accountId"=$1`,[id])).rows[0]
  if(!row)throw authorityError(404,'Cliente não encontrado.')
  const grant=(await pool.query('SELECT reason,granted_at AS "grantedAt",expires_at AS "expiresAt",granted_by AS "grantedBy",note FROM hubpages_gold_grants WHERE account_id=$1',[id])).rows[0]||null
  const order=(await pool.query('SELECT phase,amount_cents AS "amountCents",plan_version AS "planVersion",payment_status AS "paymentStatus",terms_version AS "termsVersion",accepted_at AS "acceptedAt",updated_at AS "updatedAt",(invoice_url IS NOT NULL) AS "hasInvoice" FROM hubpages_gold_orders WHERE account_id=$1',[id])).rows[0]||null
  const payments=(await pool.query('SELECT id,amount_cents AS "amountCents",state,valid_until AS "validUntil",updated_at AS "updatedAt" FROM hubpages_gold_payments WHERE account_id=$1 ORDER BY updated_at DESC LIMIT 20',[id])).rows
  const traffic=await exists('hubpages_studio_traffic')
  const pages=await exists('hubpages_studio_pages')?(await pool.query(`SELECT p.id,COALESCE(NULLIF(p.draft->>'name',''),'Página sem nome') AS name,p.editorial_status AS status,(COALESCE(p.extra->>'trashedAt','')<>'') AS trashed,
   p.extra->'publication'->>'url' AS "publicUrl",p.revision,p.updated_at AS "updatedAt",p.origin,${traffic?'(SELECT COALESCE(sum(t.visits),0)::bigint::text FROM hubpages_studio_traffic t WHERE t.page_id=p.id)':"'0'"} AS visits
   FROM hubpages_studio_pages p JOIN hubpages_page_owners o ON o.id=p.owner_id WHERE o.account_id=$1 ORDER BY p.updated_at DESC LIMIT 100`,[id])).rows:[]
  const domains=await exists('hubpages_studio_domains')?(await pool.query(`SELECT d.hostname,d.page_id AS "pageId",(d.document->>'verified')='true' AS verified,(d.document->>'enabled')='true' AS enabled,d.document->'dns'->>'checkedAt' AS "checkedAt"
   FROM hubpages_studio_domains d JOIN hubpages_page_owners o ON o.id=d.owner_id WHERE o.account_id=$1 ORDER BY d.hostname`,[id])).rows:[]
  const events=(await events_({target:id,actor:row.userId,pages:pages.map(p=>p.id),limit:50,related:true})).events
  return {customer:row,grant,order,payments,pages,domains,events}
 }
 const events_=async({before,action,actor,target,pages=[],limit:requested=100,related:relatedFlag=false})=>{
  const limit=Math.min(Math.max(Number.parseInt(requested,10)||100,1),100),related=relatedFlag===true
  if(before&&!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(before))throw authorityError(422,'Data inválida.')
  const act=typeof action==='string'&&/^[a-z.-]{1,60}$/.test(action)?action:null
  const who=typeof actor==='string'&&actor.length<=160&&actor?actor:null
  const what=typeof target==='string'&&target.length<=160&&target?target:null
  const hasPages=await exists('hubpages_studio_pages')
  // A customer's history: events by the user, on the account or on its pages.
  const filter='(CASE WHEN $7::boolean THEN (e.target=$3 OR e.actor=$2 OR e.target=ANY($4::text[])) ELSE (($2::text IS NULL OR e.actor=$2) AND ($3::text IS NULL OR e.target=$3)) END)'
  const rows=(await pool.query(`SELECT e.id,e.actor,e.action,e.target,e.outcome,e.detail,e.created_at AS "createdAt",
   COALESCE(ua.email,CASE e.actor WHEN 'legacy-owner' THEN 'Administrador principal' WHEN 'asaas-sandbox' THEN 'Asaas Sandbox' WHEN 'verified-dev-preflight' THEN 'Preparação verificada' END) AS "actorLabel",
   COALESCE(ut.email,${hasPages?"(SELECT NULLIF(p.draft->>'name','') FROM hubpages_studio_pages p WHERE p.id::text=e.target)":'NULL'},CASE WHEN e.target='legacy-owner' THEN 'Administrador principal' WHEN e.target LIKE 'gold:%' THEN 'Preço Gold' WHEN e.target='asaas-sandbox' THEN 'Asaas Sandbox' END) AS "targetLabel"
   FROM hubpages_saas_audit e LEFT JOIN hubpages_users ua ON ua.id::text=e.actor
   LEFT JOIN LATERAL (SELECT u.email FROM hubpages_users u WHERE u.account_id::text=e.target OR u.id::text=e.target ORDER BY u.created_at LIMIT 1) ut ON true
   WHERE ($1::timestamptz IS NULL OR e.created_at<$1::timestamptz) AND ${filter} AND ($5::text IS NULL OR e.action LIKE $5||'%')
   ORDER BY e.created_at DESC,e.id DESC LIMIT $6`,[before||null,who,what,pages,act,Math.min(limit,100),related])).rows
  return {events:rows,next:rows.length===Math.min(limit,100)?new Date(rows.at(-1).createdAt).toISOString():null}
 }
 const act=async(id,action,body,actor)=>{
  accountId(id)
  const reason=adminReason(body.reason)
  return transaction(async c=>{
   const account=(await c.query('SELECT status FROM hubpages_accounts WHERE id=$1 FOR UPDATE',[id])).rows[0]
   if(!account)throw authorityError(404,'Cliente não encontrado.')
   const row={status:account.status,...(await c.query(`SELECT COALESCE(bool_or(r.role='super_admin'),false) AS admin,COALESCE(array_agg(u.id::text ORDER BY u.created_at),'{}') AS users
    FROM hubpages_users u LEFT JOIN hubpages_saas_roles r ON r.subject=u.id::text WHERE u.account_id=$1`,[id])).rows[0]}
   if(!row.users.length)throw authorityError(404,'Cliente não encontrado.')
   if(row.users.includes(actor))throw authorityError(409,'Use o seu perfil para alterar a própria conta.')
   if(action==='suspend'){
    if(row.admin)throw authorityError(409,'Contas da administração não podem ser suspensas por aqui.')
    if(row.status==='suspended')throw authorityError(409,'Esta conta já está suspensa.')
    await c.query("UPDATE hubpages_accounts SET status='suspended',suspended_at=now() WHERE id=$1",[id])
    await c.query('DELETE FROM hubpages_customer_sessions WHERE user_id=ANY($1::uuid[])',[row.users])
    await audit(c,actor,'customer.suspended',id,reason)
   }else if(action==='reactivate'){
    if(row.status==='active')throw authorityError(409,'Esta conta já está ativa.')
    await c.query("UPDATE hubpages_accounts SET status='active',suspended_at=NULL WHERE id=$1",[id])
    await audit(c,actor,'customer.reactivated',id,reason)
   }else if(action==='end-sessions'){
    const ended=(await c.query('DELETE FROM hubpages_customer_sessions WHERE user_id=ANY($1::uuid[])',[row.users])).rowCount
    await audit(c,actor,'customer.sessions.ended',id,`${ended} sessão(ões) · ${reason}`.slice(0,300))
   }else if(action==='grant'){
    const until=courtesyUntil(body.until)
    const current=(await c.query('SELECT reason FROM hubpages_gold_grants WHERE account_id=$1 FOR UPDATE',[id])).rows[0]
    if(current&&current.reason!=='admin_courtesy')throw authorityError(409,'Esta conta já tem isenção permanente.')
    await c.query(`INSERT INTO hubpages_gold_grants(account_id,reason,user_id,expires_at,granted_by,note) VALUES($1,'admin_courtesy',$2,$3,$4,$5)
     ON CONFLICT(account_id) DO UPDATE SET expires_at=$3,granted_by=$4,note=$5,granted_at=now() WHERE hubpages_gold_grants.reason='admin_courtesy'`,[id,row.users[0],until,actor,reason])
    await audit(c,actor,'gold.courtesy.granted',id,`${until?'até '+until.slice(0,10):'sem prazo'} · ${reason}`.slice(0,300))
   }else if(action==='revoke-grant'){
    const removed=(await c.query("DELETE FROM hubpages_gold_grants WHERE account_id=$1 AND reason='admin_courtesy'",[id])).rowCount
    if(!removed)throw authorityError(409,'Só cortesias concedidas pela administração podem ser revogadas.')
    await audit(c,actor,'gold.courtesy.revoked',id,reason)
   }else throw authorityError(404,'Recurso não encontrado.')
   return {ok:true}
  })
 }
 const pageOwner=async(id,pageId)=>{
  accountId(id);if(typeof pageId!=='string'||!uuid.test(pageId))throw authorityError(422,'Página inválida.')
  const row=(await pool.query("SELECT p.owner_id AS \"ownerId\",p.revision,p.editorial_status AS status,(COALESCE(p.extra->>'trashedAt','')<>'') AS trashed FROM hubpages_studio_pages p JOIN hubpages_page_owners o ON o.id=p.owner_id WHERE p.id=$1 AND o.account_id=$2",[pageId,id])).rows[0]
  if(!row)throw authorityError(404,'Página não encontrada para este cliente.')
  if(row.status!=='published'||row.trashed)throw authorityError(409,'Esta página não está no ar.')
  return row
 }
 const record=(actor,action,target,detail)=>transaction(c=>audit(c,actor,action,target,detail))
 const metrics=async params=>{
  const days=[7,30,90].includes(Number(params.days))?Number(params.days):30
  const pages=await exists('hubpages_studio_pages'),traffic=await exists('hubpages_studio_traffic'),publications=await exists('hubpages_studio_publications'),events=await exists('hubpages_asaas_events')
  const series=(await pool.query(`WITH d AS (SELECT generate_series((now() AT TIME ZONE ${zone})::date-($1::int-1),(now() AT TIME ZONE ${zone})::date,interval '1 day')::date AS day)
   SELECT to_char(d.day,'YYYY-MM-DD') AS day,
   (SELECT count(*) FROM hubpages_users u WHERE (u.created_at AT TIME ZONE ${zone})::date=d.day)::int AS signups,
   (SELECT count(*) FROM hubpages_gold_orders o WHERE (o.accepted_at AT TIME ZONE ${zone})::date=d.day)::int AS checkouts,
   (SELECT count(DISTINCT p.account_id) FROM hubpages_gold_payments p WHERE p.state IN ('CONFIRMED','RECEIVED') AND p.valid_until IS NOT NULL AND ((p.valid_until AT TIME ZONE 'UTC')-interval '1 year')::date=d.day)::int AS payments,
   ${traffic?`(SELECT COALESCE(sum(t.visits),0) FROM hubpages_studio_traffic t WHERE (t.hour AT TIME ZONE ${zone})::date=d.day)::int`:'0'} AS visits
   FROM d ORDER BY d.day`,[days])).rows
  const sql=await base()
  const funnel=(await pool.query(`${sql} SELECT count(*)::int AS customers,count(*) FILTER (WHERE status='suspended')::int AS suspended,
   count(*) FILTER (WHERE access='pending')::int AS pending,count(*) FILTER (WHERE access='active')::int AS active,count(*) FILTER (WHERE access='expired')::int AS expired,count(*) FILTER (WHERE access='exempt')::int AS exempt,
   (SELECT count(*) FROM hubpages_gold_orders)::int AS checkouts,
   COALESCE(sum("amountCents") FILTER (WHERE access='active'),0)::int AS "annualCents" FROM base`)).rows[0]
  const expiring=(await pool.query(`${sql} SELECT "accountId",name,email,access,COALESCE(CASE WHEN access='exempt' THEN "exemptionUntil" END,"paidUntil") AS "until" FROM base
   WHERE (access='active' AND "paidUntil"<=now()+interval '30 days') OR (access='exempt' AND "exemptionUntil" IS NOT NULL AND "exemptionUntil"<=now()+interval '30 days') ORDER BY "until" LIMIT 20`)).rows
  const problems=(await pool.query(`SELECT p.account_id AS "accountId",u.email,p.state,p.amount_cents AS "amountCents",p.updated_at AS "updatedAt" FROM hubpages_gold_payments p
   JOIN LATERAL (SELECT email FROM hubpages_users WHERE account_id=p.account_id ORDER BY created_at LIMIT 1) u ON true
   WHERE p.state NOT IN ('CONFIRMED','RECEIVED','PENDING','RECEIVED_IN_CASH') ORDER BY p.updated_at DESC LIMIT 20`)).rows
  const live=pages?(await pool.query("SELECT count(*)::int AS n FROM hubpages_studio_pages WHERE editorial_status='published' AND COALESCE(extra->>'trashedAt','')=''")).rows[0].n:0
  const published=publications?(await pool.query('SELECT count(*)::int AS n FROM hubpages_studio_publications WHERE published_at>now()-make_interval(days=>$1::int)',[days])).rows[0].n:0
  const top=pages&&traffic?(await pool.query(`SELECT p.id,COALESCE(NULLIF(p.draft->>'name',''),'Página sem nome') AS name,p.extra->'publication'->>'url' AS "publicUrl",o.account_id AS "accountId",
   (SELECT email FROM hubpages_users WHERE account_id=o.account_id ORDER BY created_at LIMIT 1) AS email,sum(t.visits)::int AS visits
   FROM hubpages_studio_traffic t JOIN hubpages_studio_pages p ON p.id=t.page_id JOIN hubpages_page_owners o ON o.id=p.owner_id
   WHERE t.hour>now()-make_interval(days=>$1::int) GROUP BY p.id,o.account_id ORDER BY visits DESC LIMIT 10`,[days])).rows:[]
  const queue=events?(await pool.query("SELECT count(*) FILTER (WHERE processed_at IS NULL)::int AS pending,count(*) FILTER (WHERE processed_at IS NULL AND attempts>0)::int AS retrying,max(received_at) AS \"lastReceivedAt\" FROM hubpages_asaas_events")).rows[0]:null
  return {days,series,funnel:{...funnel,monthlyCents:Math.round(funnel.annualCents/12),environment:'sandbox'},expiring,problems,pages:{live,published,top},webhooks:queue}
 }
 return {customers,customer,events:events_,act,pageOwner,record,metrics,close:()=>pool.end()}
}
