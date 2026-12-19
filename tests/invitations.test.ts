import {test} from 'node:test';
import assert from 'node:assert/strict';
import {consumeInvitationFragment} from '../src/auth/invitationLink';
import {invitationEmail,deliverInvitation} from '../server/valorum-invitations/email';
const token='a'.repeat(64);
test('invite link stays in fragment and is removed from browser history without verification',()=>{
 let replaced='';
 assert.equal(consumeInvitationFragment({hash:'#invite='+token,pathname:'/',search:''},{replaceState:(_a,_b,c)=>{replaced=String(c);}}),token);
 assert.equal(replaced,'/');
 assert.equal(consumeInvitationFragment({hash:'#invite=<script>',pathname:'/',search:''},{replaceState:()=>{}}),'');
});
test('email preserves brand and privacy, includes plain text and expiring link',()=>{
 const email=invitationEmail(token);
 assert.match(email.html,/lang="pt-BR"/);assert.match(email.html,/#invite=/);
 assert.match(email.text,/uso único/);assert.doesNotMatch(email.html,/imoneytrees|mailto:/);
 assert.throws(()=>invitationEmail('<script>'));
});
test('Resend retries preserve payload and idempotency key; rejected sends never report success',async()=>{
 const calls:RequestInit[]=[];
 const fake=async(_u:unknown,options?:RequestInit)=>{calls.push(options!);return new Response(JSON.stringify({id:'email-id'}),{status:200});};
 for(let i=0;i<2;i++)assert.equal(await deliverInvitation('test-secret','Valorum <convites@valorumdash.com.br>','recipient@example.com',token,'job-id',fake as typeof fetch),'email-id');
 assert.equal(calls[0].body,calls[1].body);
 assert.equal((calls[0].headers as Record<string,string>)['Idempotency-Key'],'valorum-invite/job-id');
 const failed=async()=>new Response('{}',{status:403});
 await assert.rejects(deliverInvitation('test','from@example.com','to@example.com',token,'job',failed as typeof fetch),/Valide o domínio/);
});
