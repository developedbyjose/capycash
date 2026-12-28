// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {readDeletionIntent,writeDeletionIntent} from './deletionIntent'

afterEach(()=>{vi.restoreAllMocks();sessionStorage.clear()})
const intent={owner:'a',challengeId:'00000000-0000-0000-0000-000000000001',expiresAt:1,returned:true,uncertain:true}
it('preserves an uncertain result even after the confirmation expires',()=>{
 writeDeletionIntent(intent)
 expect(readDeletionIntent()).toEqual(intent)
 writeDeletionIntent(null)
 expect(readDeletionIntent()).toBeNull()
})
it.each(['invalid JSON','null','{}',JSON.stringify({...intent,returned:'yes'}),'x'.repeat(1025)])('ignores malformed tab storage',value=>{
 sessionStorage.setItem('capycash-account-deletion',value)
 expect(readDeletionIntent()).toBeNull()
})
it('fails before OAuth when tab storage cannot save the confirmation',()=>{
 vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('blocked')})
 expect(()=>writeDeletionIntent(intent)).toThrow('blocked')
})
