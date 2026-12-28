import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createDeleteAccountHandler } from './handler'

const owner='00000000-0000-4000-8000-0000000000a1'
const challenge='00000000-0000-4000-8000-000000000011'
const origin='https://app.example.test'
const config={url:'https://db.example.test',anonKey:'test-public-key',serviceRoleKey:'test-server-key',allowedOrigin:origin}
const calls:{path:string;body:unknown;authorization:string|null;method:string}[]=[]
let failAt='',complete=true,limited=false
let preparedResult:unknown
beforeEach(()=>{
 calls.length=0;failAt='';complete=true;limited=false
 preparedResult={prepared:true}
 vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const path=new URL(String(input)).pathname
  calls.push({path,body:init?.body?JSON.parse(String(init.body)):null,authorization:new Headers(init?.headers).get('Authorization'),method:init?.method??'GET'})
  if(limited&&path.endsWith('capycash_prepare_account_deletion'))return new Response(JSON.stringify({code:'CAPYCASH_RATE_LIMITED',details:'45'}),{status:429,headers:{'Content-Type':'application/json'}})
  if((path.endsWith(failAt)&&failAt)||(failAt==='DELETE'&&init?.method==='DELETE'))return new Response(JSON.stringify({message:'Rejected',code:failAt.includes('prepare')?'CAPYCASH_REAUTH_REQUIRED':'denied'}),{status:403,headers:{'Content-Type':'application/json'}})
  const body=path.endsWith('/user')||path.includes('/admin/users/')?{id:owner,aud:'authenticated'}:path.endsWith('capycash_deletion_complete')?complete:path.endsWith('capycash_prepare_account_deletion')?preparedResult:null
  return new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}})
 }))
})

it('returns a retryable 429 before any administrative deletion when the database limit is reached',async()=>{
 limited=true
 const response=await createDeleteAccountHandler(config)(request())
 expect(response.status).toBe(429)
 expect(response.headers.get('Retry-After')).toBe('45')
 expect(response.headers.get('Access-Control-Expose-Headers')).toBe('Retry-After')
 expect(await response.json()).toMatchObject({code:'CAPYCASH_RATE_LIMITED',retryAfterSeconds:45,deletionNotStarted:true})
 expect(calls.some(c=>c.path.includes('/admin/'))).toBe(false)
})

it.each([null,{prepared:false}])('requires explicit database preparation before deletion: %s',async result=>{
 preparedResult=result
 const response=await createDeleteAccountHandler(config)(request())
 expect(response.status).toBe(503)
 expect(calls.some(c=>c.path.includes('/admin/'))).toBe(false)
})
afterEach(()=>vi.unstubAllGlobals())
const request=(body:unknown={challengeId:challenge,confirmation:'DELETE'},headers:Record<string,string>={})=>new Request('https://db.example.test/functions/v1/delete-account',{
 method:'POST',headers:{Origin:origin,Authorization:'Bearer user-token','Content-Type':'application/json',...headers},body:JSON.stringify(body),
})

it('requires the allowed origin, explicit confirmation, a bounded JSON body, and authentication before any deletion',async()=>{
 const handler=createDeleteAccountHandler(config)
 expect((await handler(request(undefined,{Origin:'https://other.example.test'}))).status).toBe(403)
 expect((await handler(request(undefined,{Authorization:''}))).status).toBe(401)
 expect((await handler(request({challengeId:challenge,confirmation:'no'}))).status).toBe(400)
 expect((await handler(request({challengeId:challenge,confirmation:'DELETE',userId:'victim'}))).status).toBe(400)
 expect((await handler(request({confirmation:'DELETE',challengeId:'x'.repeat(2000)}))).status).toBe(413)
 expect(calls).toEqual([])
})

it('derives the target from server-verified identity, freezes through the user session, and verifies the cascade',async()=>{
 const response=await createDeleteAccountHandler(config)(request())
 expect(response.status).toBe(200)
 expect(await response.json()).toEqual({deleted:true})
 expect(calls.map(c=>c.path)).toEqual(['/auth/v1/user','/rest/v1/rpc/capycash_prepare_account_deletion',`/auth/v1/admin/users/${owner}`,`/auth/v1/admin/users/${owner}`,'/rest/v1/rpc/capycash_deletion_complete'])
 expect(calls[0].authorization).toBe('Bearer user-token')
 expect(calls[1]).toMatchObject({authorization:'Bearer user-token',body:{challenge_id:challenge}})
 expect(calls[2].authorization).toBe('Bearer test-server-key')
 expect(calls[3]).toMatchObject({method:'DELETE',body:{should_soft_delete:false}})
 expect(calls[4].body).toEqual({account_id:owner})
 expect(response.headers.get('Cache-Control')).toBe('no-store')
})

it.each(['/user','capycash_prepare_account_deletion'])(
 'never invokes administrative deletion when %s rejects authentication',async path=>{
  failAt=path
  const response=await createDeleteAccountHandler(config)(request())
  expect(response.status).toBe(path==='/user'?401:409)
  expect(calls.some(c=>c.path.includes('/admin/'))).toBe(false)
 },
)

it.each(['delete fails','cascade is incomplete','verification fails','network response is lost'])(
 'never claims success when %s',async scenario=>{
  if(scenario==='delete fails')failAt='DELETE'
  if(scenario==='cascade is incomplete')complete=false
  if(scenario==='verification fails')failAt='capycash_deletion_complete'
  if(scenario==='network response is lost')vi.stubGlobal('fetch',vi.fn(async()=>{throw new Error('offline')}))
  const response=await createDeleteAccountHandler(config)(request())
  expect(response.status).not.toBe(200)
  expect(await response.json()).not.toHaveProperty('deleted',true)
 },
)

it('handles preflight and unavailable configuration without touching any user',async()=>{
 const options=new Request('https://db.example.test/functions/v1/delete-account',{method:'OPTIONS',headers:{Origin:origin}})
 expect((await createDeleteAccountHandler(config)(options)).status).toBe(204)
 expect((await createDeleteAccountHandler({...config,serviceRoleKey:''})(request())).status).toBe(503)
 expect(calls).toEqual([])
})
