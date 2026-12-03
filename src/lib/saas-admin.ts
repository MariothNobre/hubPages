// Client for the DEV-only SuperAdmin API. Authority is decided on the server.
export type AccessState='pending'|'active'|'expired'|'exempt'
export type CustomerRow={userId:string;accountId:string;name:string;email:string;status:'active'|'suspended';suspendedAt:string|null;createdAt:string;role:string;access:AccessState;exemption:string|null;exemptionUntil:string|null;paidUntil:string|null;paymentStatus:string|null;amountCents:number|null;pages:number;livePages:number;activeSessions:number;lastSessionAt:string|null}
export type CustomerList={customers:CustomerRow[];total:number;limit:number;offset:number;summary:Record<AccessState,number>}
export type AuditEvent={id:string;actor:string;action:string;target:string;outcome:'allowed'|'denied';detail:string|null;createdAt:string;actorLabel:string|null;targetLabel:string|null}
export type AuditPage={events:AuditEvent[];next:string|null}
export type CustomerPage={id:string;name:string;status:string;trashed:boolean;publicUrl:string|null;revision:number;updatedAt:string;origin:string;visits:string}
export type CustomerDetail={customer:CustomerRow;grant:{reason:string;grantedAt:string;expiresAt:string|null;grantedBy:string|null;note:string|null}|null;order:{phase:string;amountCents:number;planVersion:number;paymentStatus:string|null;termsVersion:string;acceptedAt:string;updatedAt:string;hasInvoice:boolean}|null;payments:{id:string;amountCents:number;state:string;validUntil:string|null;updatedAt:string}[];pages:CustomerPage[];domains:{hostname:string;pageId:string;verified:boolean;enabled:boolean;checkedAt:string|null}[];events:AuditEvent[]}
export type DayPoint={day:string;signups:number;checkouts:number;payments:number;visits:number}
export type Metrics={days:number;series:DayPoint[];funnel:{customers:number;suspended:number;pending:number;active:number;expired:number;exempt:number;checkouts:number;annualCents:number;monthlyCents:number;environment:string};expiring:{accountId:string;name:string;email:string;access:AccessState;until:string}[];problems:{accountId:string;email:string;state:string;amountCents:number;updatedAt:string}[];pages:{live:number;published:number;top:{id:string;name:string;publicUrl:string|null;accountId:string|null;email:string|null;visits:number}[]};webhooks:{pending:number;retrying:number;lastReceivedAt:string|null}|null}
export type Dashboard={customers:number;activeAccounts:number;pages:number;livePages?:number;publicationSnapshots:number;recordedAccesses:string;verifiedDomains:number;infrastructure:{rssBytes:number;vpsMetricsAvailable:boolean}}
export type AdminAction='suspend'|'reactivate'|'end-sessions'|'grant'|'revoke-grant'|'sync-gold'

export async function adminGet<T>(path:string):Promise<T>{
 const response=await fetch('/api/saas/'+path,{cache:'no-store'})
 const body=await response.json().catch(()=>({}))
 if(!response.ok)throw new Error(body.message||'Não foi possível carregar.')
 return body as T
}
export async function adminPost<T>(path:string,payload:unknown):Promise<T>{
 const response=await fetch('/api/saas/'+path,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
 const body=await response.json().catch(()=>({}))
 if(!response.ok)throw new Error(body.message||'Não foi possível concluir a ação.')
 return body as T
}

export const dateTime=(value:string|null|undefined)=>value?new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}):'—'
export const dateOnly=(value:string|null|undefined)=>value?new Date(value).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):'—'
// Gold periods are whole days stored at 00:00 UTC (as the Plano Gold page shows them).
export const validDate=(value:string|null|undefined)=>value?new Date(value).toLocaleDateString('pt-BR',{timeZone:'UTC'}):'—'
export const number=(value:number|string)=>Number(value).toLocaleString('pt-BR')

export const accessLabels:Record<AccessState,string>={pending:'Aguardando pagamento',active:'Gold ativo',expired:'Vencido',exempt:'Isento'}
export const exemptionLabels:Record<string,string>={super_admin:'SuperAdmin',email_exempt:'Conta autorizada',existing_account:'Acesso anterior',admin_courtesy:'Cortesia'}
export function accessText(row:Pick<CustomerRow,'access'|'exemption'|'exemptionUntil'|'paidUntil'>){
 if(row.access==='exempt')return `Isento · ${exemptionLabels[row.exemption||'']||'isenção'}${row.exemptionUntil?' até '+dateOnly(row.exemptionUntil):''}`
 if(row.access==='active')return 'Gold ativo até '+validDate(row.paidUntil)
 if(row.access==='expired')return 'Vencido em '+validDate(row.paidUntil)
 return accessLabels.pending
}

const actionLabels:Record<string,string>={
 'role.bootstrap':'Permissão principal vinculada','permission.denied':'Acesso negado',
 'asaas.config.saved':'Chave Asaas salva','asaas.webhook.configured':'Webhook configurado','asaas.lab.created':'Laboratório criado','asaas.lab.confirmed':'Laboratório confirmado',
 'gold.price.updated':'Preço Gold alterado','gold.checkout.accepted':'Checkout Gold aceito','gold.payment.reconciled':'Pagamento conferido','gold.payment.rejected':'Pagamento divergente',
 'gold.sandbox.confirmed':'Pagamento simulado no Sandbox','gold.courtesy.granted':'Cortesia concedida','gold.courtesy.revoked':'Cortesia revogada','gold.admin.synced':'Cobrança reconsultada',
 'customer.suspended':'Conta suspensa','customer.reactivated':'Conta reativada','customer.sessions.ended':'Sessões encerradas','page.moderation.unpublished':'Página retirada do ar',
}
export const actionLabel=(action:string)=>actionLabels[action]||action
export const auditFilters:[string,string][]=[['','Todas as ações'],['customer.','Contas de clientes'],['gold.','Plano Gold'],['page.','Páginas'],['asaas.','Asaas Sandbox'],['permission.','Acessos negados']]
export const shortId=(value:string)=>/^[a-f0-9-]{36}$/.test(value)?value.slice(0,8)+'…':value
