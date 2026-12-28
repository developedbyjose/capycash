import { createClient } from '@supabase/supabase-js'

type Config={url:string;anonKey:string;serviceRoleKey:string;allowedOrigin:string}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createDeleteAccountHandler(config:Config) {
 return async(request:Request):Promise<Response>=>{
  const headers={
   'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',
   'Access-Control-Allow-Origin':config.allowedOrigin,
   'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
   'Access-Control-Allow-Methods':'POST, OPTIONS',
   'Access-Control-Expose-Headers':'Retry-After',
  }
  const reply=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers})
  if(!config.url||!config.anonKey||!config.serviceRoleKey||!config.allowedOrigin)return reply(503,'UNAVAILABLE')
  if(request.headers.get('Origin')!==config.allowedOrigin)return reply(403,'ORIGIN_NOT_ALLOWED')
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers})
  if(request.method!=='POST')return reply(405,'METHOD_NOT_ALLOWED')
  const authorization=request.headers.get('Authorization')??''
  if(!/^Bearer \S+$/i.test(authorization))return reply(401,'AUTH_REQUIRED')
  if(request.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return reply(400,'INVALID_REQUEST')
  let body:unknown
  try{
   const reader=request.body?.getReader()
   if(!reader)return reply(400,'INVALID_REQUEST')
   const decoder=new TextDecoder();let text='',size=0
   while(true){
    const {value,done}=await reader.read()
    if(done)break
    size+=value.byteLength
    if(size>1024){await reader.cancel();return reply(413,'REQUEST_TOO_LARGE')}
    text+=decoder.decode(value,{stream:true})
   }
   body=JSON.parse(text+decoder.decode())
  }catch{return reply(400,'INVALID_REQUEST')}
  if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,'INVALID_REQUEST')
  const input=body as Record<string,unknown>
  if(Object.keys(input).length!==2||input.confirmation!=='DELETE'||typeof input.challengeId!=='string'||!uuid.test(input.challengeId))return reply(400,'INVALID_REQUEST')
  try{
   const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input:RequestInfo|URL,init?:RequestInit)=>fetch(input,{...init,signal:AbortSignal.timeout(15_000)})}}
   const userClient=createClient(config.url,config.anonKey,{...options,global:{...options.global,headers:{Authorization:authorization}}})
   const {data:{user},error:authError}=await userClient.auth.getUser(authorization.slice(7))
   if(authError||!user)return reply(401,'AUTH_REQUIRED')
   // This RPC binds the challenge to the verified owner and a new, live OAuth session.
   const {data:prepared,error:prepareError}=await userClient.rpc('capycash_prepare_account_deletion',{challenge_id:input.challengeId})
   if(prepareError?.code==='CAPYCASH_RATE_LIMITED'){
    const seconds=Number(prepareError.details)
    if(!Number.isInteger(seconds)||seconds<1||seconds>600)return reply(503,'DELETION_UNCONFIRMED')
    return new Response(JSON.stringify({code:'CAPYCASH_RATE_LIMITED',message:`Too many requests. Try again in ${seconds} seconds.`,retryAfterSeconds:seconds,deletionNotStarted:true}),{status:429,headers:{...headers,'Retry-After':String(seconds)}})
   }
   if(prepareError)return reply(409,'REAUTH_REQUIRED')
   if(prepared?.prepared!==true)return reply(503,'DELETION_UNCONFIRMED')
   const admin=createClient(config.url,config.serviceRoleKey,options)
   const {error:deleteError}=await admin.auth.admin.deleteUser(user.id)
   if(deleteError)return reply(503,'DELETION_UNCONFIRMED')
   const {data:complete,error:checkError}=await admin.rpc('capycash_deletion_complete',{account_id:user.id})
   if(checkError||complete!==true)return reply(503,'DELETION_UNCONFIRMED')
   return new Response(JSON.stringify({deleted:true}),{status:200,headers})
  }catch{return reply(503,'DELETION_UNCONFIRMED')}
 }
}
