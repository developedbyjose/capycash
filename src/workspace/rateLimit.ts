export function rateLimitError(value:unknown):Error|null {
 if(!value||typeof value!=='object'||!('code' in value)||value.code!=='CAPYCASH_RATE_LIMITED')return null
 const seconds=Number('retryAfterSeconds' in value?value.retryAfterSeconds:'details' in value?value.details:NaN)
 return new Error(Number.isInteger(seconds)&&seconds>0&&seconds<=600
  ?`Too many requests. Try again in ${seconds} seconds.`
  :'Too many requests. Please wait a few minutes, then try again.')
}
