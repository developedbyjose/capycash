import {expect,it} from 'vitest'
import {rateLimitError} from './rateLimit'

it('uses the bounded server retry duration for RPC and function responses',()=>{
 expect(rateLimitError({code:'CAPYCASH_RATE_LIMITED',details:'23'})?.message).toBe('Too many requests. Try again in 23 seconds.')
 expect(rateLimitError({code:'CAPYCASH_RATE_LIMITED',retryAfterSeconds:600})?.message).toContain('600 seconds')
})
it.each([null,{},'CAPYCASH_RATE_LIMITED',{code:'P0001'}])('ignores unrelated errors',value=>{
 expect(rateLimitError(value)).toBeNull()
})
it.each([-1,0,601,1.5,'invalid',null])('uses a safe message for invalid retry times',retryAfterSeconds=>{
 expect(rateLimitError({code:'CAPYCASH_RATE_LIMITED',retryAfterSeconds})?.message).toBe('Too many requests. Please wait a few minutes, then try again.')
})
