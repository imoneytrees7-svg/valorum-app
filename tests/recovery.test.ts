import {test} from 'node:test';import assert from 'node:assert/strict';
import {normalizeEmail,registeredRecipient,confirmationEmail,sendConfirmation,mac,strongPassword,confirmationCode} from '../server/valorum-recovery/core';
test('confirmation only targets matching confirmed registered enabled account',()=>{
 const profile={user_id:'one',email:'registered@example.com',enabled:true,username:'member'};
 const user={id:'one',email:profile.email,email_confirmed_at:'2026-10-10'};
 assert.equal(registeredRecipient(profile.email,profile,user),profile.email);
 for(const p of [null,{...profile,enabled:false},{...profile,username:null},{...profile,user_id:'other'}])assert.equal(registeredRecipient(profile.email,p,user),null);
 assert.equal(registeredRecipient('attacker@example.com',profile,user),null);
 assert.equal(registeredRecipient(profile.email,profile,{...user,email:'changed@example.com'}),null);
 assert.equal(registeredRecipient(profile.email,profile,{...user,email_confirmed_at:undefined}),null);
 assert.equal(normalizeEmail(' REGISTERED@EXAMPLE.COM '),profile.email);
 assert.throws(()=>normalizeEmail('one@example.com\r\nbcc:attacker@example.com'));
});
test('OTP rendering rejects injection and HMAC binds code to challenge',async()=>{
 assert.throws(()=>confirmationEmail('<script>'));assert.throws(()=>confirmationEmail('1234567'));
 assert.match(confirmationEmail('012345').text,/10 minutos/);
 assert.notEqual(await mac('secret-a','id1:012345'),await mac('secret-a','id2:012345'));
 assert.notEqual(await mac('secret-a','id1:012345'),await mac('secret-b','id1:012345'));
 assert.equal(strongPassword('GoodPass1!'),true);for(const p of ['12345678','Password1','password1!','PASSWORD1!','Pass1!','A1!'+ 'a'.repeat(126)])assert.equal(strongPassword(p),false);
});
test('Resend confirmation uses one registered recipient and stable retry key',async()=>{
 let payload:any;let key='';const fake=async(_url:unknown,options?:RequestInit)=>{payload=JSON.parse(String(options?.body));key=(options?.headers as Record<string,string>)['Idempotency-Key'];return new Response('{"id":"message"}');};
 assert.equal(await sendConfirmation('server-secret','Valorum <convites@valorumdash.com.br>','registered@example.com','123456','challenge',fake as typeof fetch),'message');
 assert.deepEqual(payload.to,['registered@example.com']);assert.equal(key,'valorum-confirmation/challenge');assert.equal(payload.bcc,undefined);assert.equal(payload.cc,undefined);
 await assert.rejects(sendConfirmation('key','from','to','123456','challenge',(async()=>new Response('{}',{status:429})) as typeof fetch));
});


test('six digits come from native OTP without insecure random generation',()=>{assert.equal(confirmationCode('12345678'),'345678');assert.equal(confirmationCode('000012'),'000012');assert.throws(()=>confirmationCode(undefined));assert.throws(()=>confirmationCode('12345'));});
