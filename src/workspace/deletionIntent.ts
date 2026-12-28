export type DeletionIntent={owner:string;challengeId:string;expiresAt:number;returned:boolean;uncertain:boolean}
const key='capycash-account-deletion'

export function readDeletionIntent():DeletionIntent|null {
 try{
  const text=sessionStorage.getItem(key)
  if(!text||text.length>1024)return null
  const value=JSON.parse(text)
  return value&&typeof value.owner==='string'&&value.owner.length>0&&value.owner.length<=100
   &&typeof value.challengeId==='string'&&/^[0-9a-f-]{36}$/i.test(value.challengeId)
   &&typeof value.expiresAt==='number'&&Number.isFinite(value.expiresAt)&&value.expiresAt>0
   &&typeof value.returned==='boolean'&&typeof value.uncertain==='boolean'?value:null
 }catch{return null}
}

export function writeDeletionIntent(value:DeletionIntent|null) {
 if(value)sessionStorage.setItem(key,JSON.stringify(value))
 else try{sessionStorage.removeItem(key)}catch{/* Clearing unavailable tab storage must not interrupt sign-out. */}
}
