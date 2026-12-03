import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash,randomBytes,scryptSync} from 'node:crypto'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import pg from 'pg'
import {adminReason,courtesyUntil} from '../server/saas-admin.mjs'

// Pure validation, always runs.
const now=new Date('2026-12-03T12:00:00Z')
assert.equal(courtesyUntil('2027-01-10',now),'2027-01-11T02:59:59.000Z')
assert.equal(courtesyUntil('',now),null)
for(const value of ['2026-02-30','2026-12-01','2040-01-01','10/01/2027',5])assert.throws(()=>courtesyUntil(value,now),e=>e.status===422)
assert.equal(adminReason('  Pedido   do cliente '),'Pedido do cliente')
for(const value of ['abc','',undefined,'x'.repeat(241)])assert.throws(()=>adminReason(value),e=>e.status===422)
const database=process.env.HUBPAGES_TEST_DATABASE_URL
if(!database){console.log('PASS: SuperAdmin reason and courtesy validation. PostgreSQL/HTTP integration requires exclusive CI database.');process.exit(0)}
assert.equal(new URL(database).pathname,'/hubpages_ci','Only exclusive CI database permitted')
const schema='saas_admin_ci_'+randomBytes(6).toString('hex')
const root=new pg.Pool({connectionString:database,max:1})
await root.query(`CREATE SCHEMA ${schema}`)
const target=new URL(database);target.searchParams.set('options',`-c search_path=${schema}`)
const pool=new pg.Pool({connectionString:target.href,max:1})
const directory=await mkdtemp(join(tmpdir(),'hubpages-saas-admin-'))
const file=join(directory,'content.json'),checkpoint=join(directory,'checkpoint.json')
const password='LocalSaasAdminPassword123!',salt=Buffer.from('local-saas-admin')
const hash=`scrypt$${salt.toString('base64url')}$${scryptSync(password,salt,64).toString('base64url')}`
const legacy={admin:{email:'admin@example.test',name:'Admin preserved',passwordHash:hash},pages:{},analytics:{}}
await writeFile(file,JSON.stringify(legacy))
await writeFile(checkpoint,JSON.stringify({principal:'legacy-owner',ownerId:'legacy-owner',legacyPassword:createHash('sha256').update(hash).digest('hex'),users:[]}))
const base='http://localhost:4202';let child;let stderr=''
async function start(){
 stderr=''
 child=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,DATABASE_URL:target.href,DATA_FILE:file,STATIC_DIR:resolve('dist'),PORT:'4202',APP_ORIGINS:base,HUBPAGES_DEV_PUBLIC_ORIGIN:base,HUBPAGES_ENV:'development',HUBPAGES_PLATFORM_ENABLED:'true',HUBPAGES_CUSTOM_DOMAINS_ENABLED:'true',HUBPAGES_CUSTOMER_SIGNUP_ENABLED:'true',HUBPAGES_SESSION_SECRET:'local-only-saas-admin-secret',HUBPAGES_SAAS_ADMIN_ENABLED:'true',HUBPAGES_SAAS_CHECKPOINT_PATH:checkpoint},stdio:['ignore','pipe','pipe']})
 child.stderr.on('data',d=>{stderr+=d.toString()})
 await new Promise((done,reject)=>{const timer=setTimeout(()=>reject(new Error('Server did not start: '+stderr)),30000);child.stdout.once('data',()=>{clearTimeout(timer);done()});child.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exit '+code+': '+stderr))})})
}
async function stop(){if(child?.exitCode===null)await new Promise(done=>{child.once('exit',done);child.kill()})}
const request=(path,method='GET',body,cookie='',origin=base)=>fetch(base+path,{method,headers:{...(origin?{Origin:origin}:{}),Cookie:cookie,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})})
const json=async response=>{const value=await response.json();return value}
const cookieOf=r=>r.headers.get('set-cookie').split(';')[0]
const login=async email=>request('/api/platform/login','POST',{email,password})
try{
 await start()
 const admin=cookieOf(await login(legacy.admin.email))
 const config=await json(await request('/api/customer/config'))
 const register=async(name,email)=>{const r=await request('/api/customer/register','POST',{name,email,password,acceptTerms:true,termsVersion:config.termsVersion});assert.equal(r.status,201);return cookieOf(r)}
 let alice=await register('Alice QA','alice@example.test')
 const bob=await register('Bob QA','bob@example.test')
 // Authority: anonymous 401, customer 403, no mutation through GET.
 assert.equal((await request('/api/saas/admin/customers')).status,401)
 for(const path of ['customers','metrics'])assert.equal((await request('/api/saas/admin/'+path,'GET',undefined,alice)).status,403)
 assert.equal((await request('/api/saas/admin/customers','POST',{},admin)).status,405)
 // Paged list with access state, search and filters.
 const list=await json(await request('/api/saas/admin/customers?limit=1','GET',undefined,admin))
 assert.equal(list.total,2);assert.equal(list.customers.length,1);assert.equal(list.summary.pending,2)
 assert.equal(list.customers[0].passwordHash,undefined)
 const found=await json(await request('/api/saas/admin/customers?q=alice','GET',undefined,admin))
 assert.equal(found.total,1);const aliceId=found.customers[0].accountId;assert.equal(found.customers[0].access,'pending')
 assert.equal((await json(await request('/api/saas/admin/customers?q=%25','GET',undefined,admin))).total,0,'LIKE wildcards are literal')
 const bobId=(await json(await request('/api/saas/admin/customers?q=bob','GET',undefined,admin))).customers[0].accountId
 const detail=await json(await request('/api/saas/admin/customers/'+aliceId,'GET',undefined,admin))
 assert.equal(detail.customer.email,'alice@example.test');assert.deepEqual(detail.pages,[]);assert.equal(detail.order,null)
 assert.ok(!JSON.stringify(detail).includes('password'))
 assert.equal((await request('/api/saas/admin/customers/00000000-0000-4000-8000-000000000000','GET',undefined,admin)).status,404)
 // Changes: reauthentication, origin, reason and customer cannot act.
 const act=(action,body,cookie=admin,origin=base)=>request(`/api/saas/admin/customers/${aliceId}/${action}`,'POST',body,cookie,origin)
 assert.equal((await act('suspend',{currentPassword:password,reason:'Teste de suspensão'},alice)).status,403)
 assert.equal((await act('suspend',{reason:'Teste de suspensão'})).status,403)
 assert.equal((await act('suspend',{currentPassword:password,reason:'Teste de suspensão'},admin,'')).status,403)
 assert.equal((await act('suspend',{currentPassword:password,reason:'abc'})).status,422)
 assert.equal((await act('delete',{currentPassword:password,reason:'Ação inexistente'})).status,404)
 const suspended=await act('suspend',{currentPassword:password,reason:'Teste de suspensão'})
 assert.equal(suspended.status,200);assert.equal((await json(suspended)).customer.status,'suspended')
 assert.equal((await request('/api/platform/profile','GET',undefined,alice)).status,401,'Suspension ends sessions')
 assert.equal((await login('alice@example.test')).status,401,'Suspended account cannot sign in')
 assert.equal((await act('suspend',{currentPassword:password,reason:'Teste de suspensão'})).status,409)
 assert.equal((await json(await request('/api/saas/admin/customers?status=suspended','GET',undefined,admin))).total,1)
 assert.equal((await act('reactivate',{currentPassword:password,reason:'Reativação de teste'})).status,200)
 const relogin=await login('alice@example.test');assert.equal(relogin.status,200);alice=cookieOf(relogin)
 // Courtesy access unlocks the Studio until a date, and can be revoked.
 assert.equal((await request('/api/platform/pages','GET',undefined,alice)).status,402)
 assert.equal((await act('grant',{currentPassword:password,reason:'Cortesia de teste',until:'2020-01-01'})).status,422)
 const until=new Date(Date.now()+20*86400000).toISOString().slice(0,10)
 const granted=await json(await act('grant',{currentPassword:password,reason:'Cortesia de teste',until}))
 assert.equal(granted.customer.access,'exempt');assert.equal(granted.grant.reason,'admin_courtesy');assert.equal(granted.grant.expiresAt.slice(0,10),new Date(new Date(until+'T23:59:59-03:00')).toISOString().slice(0,10))
 assert.equal((await request('/api/platform/pages','GET',undefined,alice)).status,200)
 const goldAccess=await json(await request('/api/saas/gold/access','GET',undefined,alice))
 assert.equal(goldAccess.access.reason,'admin_courtesy');assert.ok(goldAccess.access.validUntil)
 const metrics=await json(await request('/api/saas/admin/metrics?days=7','GET',undefined,admin))
 assert.equal(metrics.series.length,7);assert.equal(metrics.series.reduce((s,d)=>s+d.signups,0),2)
 assert.equal(metrics.funnel.customers,2);assert.equal(metrics.funnel.exempt,1);assert.equal(metrics.funnel.environment,'sandbox')
 assert.equal(metrics.expiring.length,1,'Courtesy ending within 30 days is listed')
 assert.equal((await act('revoke-grant',{currentPassword:password,reason:'Fim da cortesia'})).status,200)
 assert.equal((await request('/api/platform/pages','GET',undefined,alice)).status,402)
 assert.equal((await act('revoke-grant',{currentPassword:password,reason:'Fim da cortesia'})).status,409)
 // Permanent exemptions are not replaced by a courtesy.
 await pool.query("INSERT INTO hubpages_gold_grants(account_id,reason) VALUES($1,'existing_account')",[bobId])
 assert.equal((await request(`/api/saas/admin/customers/${bobId}/grant`,'POST',{currentPassword:password,reason:'Cortesia de teste'},admin)).status,409)
 assert.equal((await request(`/api/saas/admin/customers/${bobId}/revoke-grant`,'POST',{currentPassword:password,reason:'Revogação indevida'},admin)).status,409)
 // Ending sessions signs the customer out without suspending.
 const ended=await json(await act('end-sessions',{currentPassword:password,reason:'Encerrar sessões de teste'}))
 assert.equal(ended.customer.status,'active');assert.equal(ended.customer.activeSessions,0)
 assert.equal((await request('/api/platform/profile','GET',undefined,alice)).status,401)
 assert.equal((await request('/api/platform/profile','GET',undefined,bob)).status,200,'Other customers keep their sessions')
 // Moderation only reaches pages owned by that customer and live.
 assert.equal((await act('pages/00000000-0000-4000-8000-000000000000/unpublish',{currentPassword:password,reason:'Página de teste'})).status,404)
 assert.equal((await act('pages/not-a-page/unpublish',{currentPassword:password,reason:'Página de teste'})).status,404)
 // Legible, filterable audit without secrets.
 const audit=await json(await request('/api/saas/admin/audit?action=customer.&limit=10','GET',undefined,admin))
 const suspension=audit.events.find(e=>e.action==='customer.suspended')
 assert.equal(suspension.detail,'Teste de suspensão');assert.equal(suspension.actorLabel,'Administrador principal');assert.equal(suspension.targetLabel,'alice@example.test')
 assert.ok(audit.events.every(e=>e.action.startsWith('customer.')))
 assert.ok(!JSON.stringify(audit).includes(password));assert.ok(!JSON.stringify(audit).includes(hash))
 const history=await json(await request('/api/saas/admin/customers/'+aliceId,'GET',undefined,admin))
 assert.ok(['customer.suspended','customer.reactivated','gold.courtesy.granted','gold.courtesy.revoked','customer.sessions.ended'].every(a=>history.events.some(e=>e.action===a)))
 assert.ok(!history.events.some(e=>e.target===bobId),'History is scoped to the customer')
 await assert.rejects(pool.query('UPDATE hubpages_saas_audit SET detail=NULL'),/append-only/)
 // Restart keeps migration 014 idempotent and state preserved.
 await stop();await start()
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM hubpages_schema_migrations WHERE version=14')).rows[0].n,1)
 assert.equal((await json(await request('/api/saas/admin/customers','GET',undefined,admin))).total,2)
 console.log('PASS: SuperAdmin customer list/detail, reauthenticated suspension, sessions, courtesy, moderation scope, metrics and readable append-only audit on PostgreSQL')
}finally{await stop();await pool.end();await root.query(`DROP SCHEMA ${schema} CASCADE`);await root.end()}
