// Módulo Patrimônio (T-0015): cálculos e validações da produção web 25/10.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultDataForMonth} from '../src/lib/types';
import {
 portfolio,portfolioSummary,upsertPosition,applyMovement,monthlyReturn,correctPosition,carryOverBalance,canCarryOver,
 simulatePlan,requiredWealth,allocationRow,eventStatus,eventIcs,validatePortfolioData,validateBackupInvestments,validateInvestment,
 isoDate,monthPrefix,newPosition,type PortfolioData,type PortfolioMonth,type InvestmentLine,type InvestmentEvent,
} from '../src/lib/portfolio';

const empty=(key='2027-09'):PortfolioData=>({...defaultDataForMonth(key,true),investRF:[],investRV:[]});
const stock=(id:string,quantity:number,price:number,extra:Partial<InvestmentLine['investment']>={},line:Partial<InvestmentLine>={}):InvestmentLine=>({id,item:id.toUpperCase(),previsto:0,real:quantity*price,investment:{assetClass:'stock',quantity,averageCost:price,price,priceDate:'2027-09-01',...extra},...line});
const month=(key:string,label:string,year:number,data:PortfolioData):PortfolioMonth=>({id:key,month_key:key,label,year,active:true,data});

test('carteira: totais por classe, caixa, proventos estimados e DY ponderado',()=>{
 const data:PortfolioData={...empty(),investmentCash:500,
  investRV:[stock('bbse3',100,30,{dividend12m:2.4}),{id:'h',item:'HGLG11',previsto:0,real:1600,investment:{assetClass:'fii',quantity:10,dividend12m:13.2}},{id:'x',item:'Antigo',previsto:0,real:400}],
  investRF:[{id:'cdb',item:'CDB',previsto:0,real:2000}]};
 const p=portfolio(data);
 assert.deepEqual(p.totals,{stock:3000,fii:1600,fixed:2000,unclassified:400});
 assert.equal(p.invested,7000);assert.equal(p.cash,500);assert.equal(p.total,7500);
 assert.equal(p.annualIncome,100*2.4+10*13.2);assert.equal(p.monthlyIncome,p.annualIncome/12);
 // "Antigo" (a classificar, sem quantidade) torna a estimativa incompleta: sem DY.
 assert.equal(p.incomeComplete,false);assert.equal(p.dy,null);assert.equal(p.incomeCoveredValue,4600);assert.equal(p.variableValue,5000);
 const complete=portfolio({...data,investRV:data.investRV.slice(0,2)});
 assert.ok(Math.abs(complete.dy!-372/4600)<1e-12);
 assert.equal(portfolio(empty()).cash,null);
 assert.deepEqual(portfolioSummary(data),{totals:p.totals,invested:7000});
});

test('cadastro de posição: substitui pelo id e move entre renda fixa e variável',()=>{
 let data=upsertPosition(empty(),stock('a',10,20),'stock');
 assert.equal(data.investmentBalanceRecorded,true);assert.equal(data.investRV.length,1);
 data=upsertPosition(data,{...data.investRV[0],investment:{assetClass:'fixed'}},'fixed');
 assert.equal(data.investRV.length,0);assert.equal(data.investRF.length,1);
 assert.throws(()=>upsertPosition(empty(),{...stock('b',1,1),item:'  '},'stock'),/Informe nome e saldo válidos\./);
 assert.throws(()=>upsertPosition(empty(),stock('c',1,1,{ticker:'abc$'}),'stock'),/Ticker inválido\./);
 assert.throws(()=>upsertPosition(empty(),{...stock('d',1,1),real:-1},'stock'),/Informe nome e saldo válidos\./);
 assert.equal(newPosition('fii','n').investment!.source,'Informado pelo usuário');
});

test('validação de posição: classe, números, cotação, ticker e datas',()=>{
 assert.throws(()=>validateInvestment({assetClass:'cripto' as never}),/Classe de investimento inválida\./);
 assert.throws(()=>validateInvestment({assetClass:'stock',quantity:-1}),/Valor inválido: quantity/);
 assert.throws(()=>validateInvestment({assetClass:'stock',rate:Infinity}),/Valor inválido: rate/);
 assert.throws(()=>validateInvestment({assetClass:'stock',price:0}),/A cotação deve ser maior que zero\./);
 assert.throws(()=>validateInvestment({assetClass:'stock',ticker:'BB'}),/Ticker inválido\./);
 assert.throws(()=>validateInvestment({assetClass:'fixed',maturity:'2027-02-30'}),/Data inválida\./);
 assert.doesNotThrow(()=>validateInvestment({assetClass:'stock',ticker:'TAEE11',price:35.5,priceDate:'2027-09-01'}));
 assert.equal(isoDate('2028-02-29'),true);assert.equal(isoDate('2027-02-29'),false);assert.equal(isoDate('27-09-01'),false);
 assert.equal(monthPrefix('2027-09'),'2027-09');assert.equal(monthPrefix('agosto'),'2026-08');
});

test('movimentações: aporte, retirada, compra com custo médio, venda e caixa insuficiente',()=>{
 assert.throws(()=>applyMovement(empty(),{id:'m',date:'2027-09-02',kind:'deposit',amount:100,fees:0}),/Informe o saldo de abertura do caixa de investimentos\./);
 let data:PortfolioData={...upsertPosition(empty(),stock('a',10,20),'stock'),investmentCash:0};
 data=applyMovement(data,{id:'d1',date:'2027-09-02',kind:'deposit',amount:1000,fees:2});
 assert.equal(data.investmentCash,998);
 assert.strictEqual(applyMovement(data,{id:'d1',date:'2027-09-02',kind:'deposit',amount:1000,fees:2}),data,'idempotente pelo id');
 data=applyMovement(data,{id:'w1',date:'2027-09-03',kind:'withdraw',amount:100,fees:1});
 assert.equal(data.investmentCash,897);
 // Compra de 10 a 25 com R$ 5 de custos: custo médio (10*20 + 250 + 5)/20 = 22,75; valor pela cotação cadastrada (20).
 data=applyMovement(data,{id:'b1',date:'2027-09-04',kind:'buy',itemId:'a',quantity:10,price:25,amount:250,fees:5});
 const a=data.investRV.find(i=>i.id==='a')!;
 assert.equal(data.investmentCash,642);assert.equal(a.investment!.quantity,20);assert.equal(a.investment!.averageCost,22.75);assert.equal(a.real,400);
 data=applyMovement(data,{id:'s1',date:'2027-09-05',kind:'sell',itemId:'a',quantity:5,price:30,amount:150,fees:1});
 assert.equal(data.investmentCash,791);assert.equal(data.investRV[0].investment!.quantity,15);assert.equal(data.investRV[0].investment!.averageCost,22.75);
 assert.equal(data.investmentMovements!.length,4);
 assert.throws(()=>applyMovement(data,{id:'s2',date:'2027-09-05',kind:'sell',itemId:'a',quantity:16,price:1,amount:16,fees:0}),/Quantidade insuficiente para venda\./);
 assert.throws(()=>applyMovement(data,{id:'b2',date:'2027-09-05',kind:'buy',itemId:'a',quantity:100,price:10,amount:1000,fees:0}),/Caixa insuficiente\. Registre o aporte externo antes da compra\./);
 assert.throws(()=>applyMovement(data,{id:'b3',date:'2027-09-05',kind:'buy',itemId:'a',quantity:2,price:10,amount:21,fees:0}),/Total da operação inconsistente\./);
 assert.throws(()=>applyMovement(data,{id:'b4',date:'2027-09-05',kind:'buy',itemId:'zz',quantity:1,price:1,amount:1,fees:0}),/Informe quantidade, preço e custo médio da posição\./);
 assert.throws(()=>applyMovement(data,{id:'x',date:'2027-13-01',kind:'deposit',amount:1,fees:0}),/Movimentação inválida\./);
 assert.throws(()=>applyMovement(data,{id:'y',date:'2027-09-01',kind:'deposit',amount:0,fees:0}),/Movimentação inválida\./);
});

test('venda total fracionária (T-0021, T-0015 MENOR 3): resíduo de ponto flutuante não recusa a venda e zera a posição',()=>{
 let data:PortfolioData={...upsertPosition(empty(),stock('f',0.3,100),'stock'),investmentCash:0};
 data=applyMovement(data,{id:'s1',date:'2027-09-02',kind:'sell',itemId:'f',quantity:0.1,price:100,amount:10,fees:0});
 assert.ok(0.3-0.1-0.2<0,'o caso reproduz o erro de ponto flutuante');
 data=applyMovement(data,{id:'s2',date:'2027-09-03',kind:'sell',itemId:'f',quantity:0.2,price:100,amount:20,fees:0});
 const f=data.investRV.find(i=>i.id==='f')!;
 assert.equal(f.investment!.quantity,0);assert.equal(f.real,0);assert.equal(data.investmentCash,30);
 // Vender além do que existe continua recusado.
 assert.throws(()=>applyMovement(data,{id:'s3',date:'2027-09-04',kind:'sell',itemId:'f',quantity:0.001,price:100,amount:0.1,fees:0}),/Quantidade insuficiente para venda\./);
});

test('proventos: recebimento confere o evento, marca recebido e entra no caixa',()=>{
 const event:InvestmentEvent={id:'ev',itemId:'a',label:'Provento',perUnit:0.5,paymentDate:'2027-09-15',eligibleQuantity:10,eligibilityConfirmed:true,lead:3};
 const base:PortfolioData={...upsertPosition(empty(),stock('a',10,20),'stock'),investmentCash:0,investmentEvents:[event]};
 const done=applyMovement(base,{id:'receipt-ev',eventId:'ev',date:'2027-09-15',kind:'income',amount:5,fees:0});
 assert.equal(done.investmentCash,5);assert.equal(done.investmentEvents![0].received,true);
 assert.throws(()=>applyMovement(done,{id:'receipt-2',eventId:'ev',date:'2027-09-15',kind:'income',amount:5,fees:0}),/Confirme a quantidade elegível e o recebimento do provento\./);
 assert.throws(()=>applyMovement(base,{id:'r',eventId:'ev',date:'2027-09-15',kind:'income',amount:6,fees:0}),/Valor recebido difere do evento\./);
 assert.throws(()=>applyMovement({...base,investmentEvents:[{...event,eligibilityConfirmed:false}]},{id:'r',eventId:'ev',date:'2027-09-15',kind:'income',amount:5,fees:0}),/Confirme a quantidade/);
 // Situação do aviso em relação a hoje.
 assert.equal(eventStatus(event,'2027-09-15'),'Pagamento previsto para hoje');
 assert.equal(eventStatus(event,'2027-09-13'),'Previsto em 2 dias · Alerta ativo');
 assert.equal(eventStatus(event,'2027-09-01'),'Previsto em 14 dias');
 assert.equal(eventStatus(event,'2027-09-20'),'Data prevista passada — recebimento não confirmado');
 assert.equal(eventStatus({...event,paymentDate:undefined},'2027-09-20'),'Data a definir');
 assert.equal(eventStatus({...event,received:true},'2027-09-20'),'Recebimento confirmado');
});

test('calendário .ics do provento: formato RFC 5545, escape, dobra de linha e alarme',()=>{
 const ics=eventIcs({id:'ev;1',itemId:'a',label:'Provento, JCP',perUnit:1,paymentDate:'2027-09-15',lead:7},'TAEE11 Transmissora Aliança de Energia Elétrica S.A. — unit com nome bem comprido',new Date('2027-09-01T10:20:30.456Z'));
 const lines=ics.split('\r\n');
 assert.equal(lines[0],'BEGIN:VCALENDAR');assert.ok(lines.includes('PRODID:-//Valorum//Proventos//PT-BR'));
 assert.ok(lines.includes('UID:ev\\;1@valorumdash.com.br'));assert.ok(lines.includes('DTSTAMP:20270901T102030Z'));
 assert.ok(lines.includes('DTSTART;VALUE=DATE:20270915'));assert.ok(lines.includes('TRIGGER:-P7D'));
 assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
 assert.ok(lines.some(l=>l.startsWith(' ')),'linha longa dobrada');
 for(const l of lines)assert.ok(new TextEncoder().encode(l).length<=75,'linha com até 75 octetos');
 assert.match(ics.replace(/\r\n /g,''),/SUMMARY:TAEE11 .* — Provento\\, JCP/);
 assert.throws(()=>eventIcs({id:'e',itemId:'a',label:'P',perUnit:1,lead:3},'X'),/Pagamento sem data definida\./);
});

test('rendimento apurado: exige confirmação e valor inicial; considera compras, vendas e proventos',()=>{
 const data:PortfolioData={...empty(),investmentOpeningRecorded:true,
  investRV:[stock('a',10,25,{},{valorInicial:200})],investRF:[{id:'cdb',item:'CDB',previsto:0,real:1010,valorInicial:1000}],
  investmentMovements:[{id:'b',date:'2027-09-02',kind:'buy',amount:40,fees:1},{id:'s',date:'2027-09-03',kind:'sell',amount:20,fees:1},{id:'i',date:'2027-09-04',kind:'income',amount:3,fees:0}]};
 // 1260 − 1200 − 41 + 19 + 3 = 41
 assert.equal(monthlyReturn(data),41);
 assert.equal(monthlyReturn({...data,investmentOpeningRecorded:false}),null);
 assert.equal(monthlyReturn({...data,investRF:[{id:'cdb',item:'CDB',previsto:0,real:1010}]}),null);
});

test('saldo transportado: último mês anterior com saldo, valor inicial, caixa e proventos pendentes',()=>{
 const aug:PortfolioData={...empty('2027-08'),investmentBalanceRecorded:true,investmentCash:150,
  investRV:[stock('a',10,20,{},{rendimentoMensal:12})],investRF:[{id:'cdb',item:'CDB',previsto:0,real:1000}],
  investmentEvents:[
   {id:'pago',itemId:'a',label:'P',perUnit:1,paymentDate:'2027-09-10',lead:3,received:true},
   {id:'velho',itemId:'a',label:'P',perUnit:1,paymentDate:'2027-08-20',lead:3},
   {id:'futuro',itemId:'a',label:'P',perUnit:1,paymentDate:'2027-09-10',lead:3},
   {id:'semdata',itemId:'a',label:'P',perUnit:1,lead:3}]};
 const jul=empty('2027-07');jul.investRF=[{id:'old',item:'Antigo',previsto:0,real:5}];
 const sep=empty('2027-09');
 const months=[month('2027-07','Julho',2027,jul),month('2027-08','Agosto',2027,aug),month('2027-09','Setembro',2027,sep)];
 assert.equal(canCarryOver(sep),true);
 const out=carryOverBalance(months,'2027-09',sep);
 assert.equal(out.investRV[0].valorInicial,200);assert.equal(out.investRV[0].rendimentoMensal,undefined);assert.equal(out.investRV[0].id,'a','mesmo id');
 assert.equal(out.investRF[0].valorInicial,1000);assert.equal(out.investmentCash,150);
 assert.equal(out.investmentBalanceRecorded,true);assert.equal(out.investmentOpeningRecorded,false);
 assert.deepEqual(out.investmentEvents!.map(e=>e.id),['futuro','semdata']);
 assert.deepEqual(out.entradas,sep.entradas,'receitas e despesas do mês preservadas');
 assert.equal(canCarryOver(out),false);
 assert.throws(()=>carryOverBalance(months,'2027-07',jul),/Nenhum saldo anterior para transportar\./);
});

test('correção de saldo: zerar mantém a linha, excluir retira; reabre a confirmação do mês',()=>{
 const data:PortfolioData={...empty(),investmentOpeningRecorded:true,investRV:[stock('a',10,20)],investRF:[{id:'c',item:'CDB',previsto:5,real:100,pctCarteira:10}]};
 const zero=correctPosition(data,'a','zero');
 assert.equal(zero.investRV[0].real,0);assert.equal(zero.investRV[0].investment!.quantity,0);assert.equal(zero.investmentOpeningRecorded,false);
 const zeroRf=correctPosition(data,'c','zero');assert.deepEqual([zeroRf.investRF[0].real,zeroRf.investRF[0].previsto,zeroRf.investRF[0].pctCarteira],[0,0,0]);
 assert.equal(correctPosition(data,'c','remove').investRF.length,0);
 assert.throws(()=>correctPosition(data,'zz','zero'),/Esta posição não está mais no mês selecionado\. Atualize a tela\./);
 assert.throws(()=>correctPosition(data,'a','sell' as never),/Correção inválida\./);
});

test('planejador: simulação com e sem reinvestimento, patrimônio necessário e alocação',()=>{
 // 10.000 com R$ 1.200/ano de proventos = 1% ao mês; aporte de 100 no fim do mês.
 const withR=simulatePlan(10000,1200,100,2,true)!;
 assert.ok(Math.abs(withR[0].position-10200)<1e-9);assert.ok(Math.abs(withR[1].income-102)<1e-9);assert.ok(Math.abs(withR[1].position-10402)<1e-9);assert.equal(withR[1].cash,0);
 const without=simulatePlan(10000,1200,100,2,false)!;
 assert.ok(Math.abs(without[1].cash-201)<1e-9);assert.ok(Math.abs(without[1].position-10200)<1e-9);assert.ok(Math.abs(without[1].total-10401)<1e-9);
 assert.equal(simulatePlan(0,0,100,12,true),null);
 assert.throws(()=>simulatePlan(1,1,-1,12,true),/Parâmetros de simulação inválidos\./);
 assert.throws(()=>simulatePlan(1,1,1,0,true),/Parâmetros de simulação inválidos\./);
 assert.equal(requiredWealth(2000,0.08),300000);assert.equal(requiredWealth(2000,null),null);assert.equal(requiredWealth(2000,0),null);
 assert.deepEqual(allocationRow({assetClass:'stock',price:30,dividend12m:2.4},1000,8),{quantity:33,cost:990,leftover:10,referencePrice:30});
 assert.deepEqual(allocationRow({assetClass:'stock'},1000,8),{quantity:null,cost:null,leftover:null,referencePrice:null});
});

test('validações de gravação e de backup: caixa, duplicados, movimentos, proventos e valores iniciais',()=>{
 assert.doesNotThrow(()=>validatePortfolioData(empty()));
 assert.throws(()=>validatePortfolioData({...empty(),investmentCash:-1}),/Caixa de investimentos inválido\./);
 assert.throws(()=>validatePortfolioData({...empty(),investmentMovements:[{id:'a',date:'2027-09-01',kind:'deposit',amount:1,fees:0},{id:'a',date:'2027-09-01',kind:'deposit',amount:1,fees:0}]}),/Registros de investimentos inválidos ou duplicados\./);
 assert.throws(()=>validatePortfolioData({...empty(),investmentMovements:[{id:'a',date:'2027-09-01',kind:'gift' as never,amount:1,fees:0}]}),/Movimentação inválida\./);
 assert.throws(()=>validatePortfolioData({...empty(),investmentEvents:[{id:'e',itemId:'a',label:'P',perUnit:1,lead:5}]}),/Provento inválido\./);
 assert.throws(()=>validatePortfolioData({...empty(),investmentEvents:[{id:'e',itemId:'a',label:'P',perUnit:1,lead:3,exDate:'2027-02-31'}]}),/Provento inválido\./);
 assert.throws(()=>validatePortfolioData({...empty(),investRV:[stock('a',1,1,{ticker:'x'})]}),/Ticker inválido\./);
 const backup=(data:unknown)=>({tables:{months:[{month_key:'2027-09',data}]}});
 assert.doesNotThrow(()=>validateBackupInvestments(backup({})));
 assert.doesNotThrow(()=>validateBackupInvestments(backup(empty())));
 assert.throws(()=>validateBackupInvestments(backup({...empty(),investRF:[{id:'c',item:'C',previsto:0,real:1,valorInicial:'1'}]})),/Lançamentos pessoais inválidos\./);
 assert.throws(()=>validateBackupInvestments(backup({...empty(),investmentCash:Number.NaN})),/Caixa de investimentos inválido\./);
});

// B3: o cliente fala com um servidor HTTP falso local (127.0.0.1). Nem o Supabase nem a função real são chamados.
import {createServer} from 'node:http';
import {queryB3,canQueryB3,B3_TICKER,B3_TIMEOUT_MS,type B3Transport} from '../src/lib/b3';

test('cliente B3: contrato da valorum-b3 contra servidor falso, validação da resposta e erros',async()=>{
 const seen:any[]=[];let rawReply:string|undefined;let reply:(body:any)=>[number,unknown]=(b)=>[200,{ticker:b.ticker,source:'B3',events:[],fetchedAt:'2027-09-10T12:00:00Z',latestDataCom:'2027-08-28'}];
 const server=createServer((req,res)=>{let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{const body=JSON.parse(raw);seen.push({method:req.method,url:req.url,headers:req.headers,body});const [status,out]=reply(body);res.writeHead(status,{'content-type':'application/json'});res.end(rawReply??JSON.stringify(out));});});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',()=>r()));
 const port=(server.address() as any).port;
 const transport:B3Transport={endpoint:`http://127.0.0.1:${port}/functions/v1/valorum-b3`,apiKey:'chave-falsa',accessToken:async()=>'token-falso'};
 try{
  const ok=await queryB3('TAEE11','stock',transport);
  assert.equal(ok.latestDataCom,'2027-08-28');
  assert.equal(seen[0].method,'POST');assert.equal(seen[0].url,'/functions/v1/valorum-b3');
  assert.equal(seen[0].headers.authorization,'Bearer token-falso');assert.equal(seen[0].headers.apikey,'chave-falsa');
  assert.deepEqual(seen[0].body,{ticker:'TAEE11',assetClass:'stock'});
  reply=()=>[503,{}];
  await assert.rejects(queryB3('TAEE11','stock',transport),/B3 indisponível no momento\./);
  reply=(b)=>[200,{ticker:b.ticker,source:'OUTRA',events:[],fetchedAt:'x'}];
  await assert.rejects(queryB3('TAEE11','stock',transport),/Resposta B3 inválida\./);
  reply=()=>[200,{ticker:'BBSE3',source:'B3',events:[],fetchedAt:'x'}];
  await assert.rejects(queryB3('TAEE11','stock',transport),/Resposta B3 inválida\./);
  reply=(b)=>[200,{ticker:b.ticker,source:'B3',fetchedAt:'x'}];
  await assert.rejects(queryB3('HGLG11','fii',transport),/Resposta B3 inválida\./);
  // T-0021 (T-0015 MENOR 1): corpo que não é JSON (página de erro de proxy) e corpo "null" mostram a mensagem amigável.
  rawReply='<html>Bad gateway</html>';
  await assert.rejects(queryB3('TAEE11','stock',transport),(e:any)=>e.message==='Resposta B3 inválida.');
  rawReply='null';
  await assert.rejects(queryB3('TAEE11','stock',transport),(e:any)=>e.message==='Resposta B3 inválida.');
  rawReply=undefined;
  const calls=seen.length;
  await assert.rejects(queryB3('TAEE11','stock',{...transport,accessToken:async()=>null}),/Entre com internet para consultar a B3\./);
  assert.equal(seen.length,calls,'sem sessão não chama o servidor');
 }finally{server.close();}
 assert.equal(canQueryB3('TAEE11','stock'),true);assert.equal(canQueryB3('HGLG11','fii'),true);
 assert.equal(canQueryB3('TAEE11','fixed'),false);assert.equal(canQueryB3('ABC3','stock'),false);assert.equal(canQueryB3(undefined,'stock'),false);
 assert.ok(B3_TICKER.test('ISAE4'));assert.ok(!B3_TICKER.test('BTLG12'));
});

test('cliente B3 (T-0022): o prazo cobre a obtenção do token; o cancelamento externo durante o token é AbortError',async()=>{
 let requests=0;
 const stuck:B3Transport={endpoint:'http://127.0.0.1/',apiKey:'chave-falsa',accessToken:()=>new Promise<string|null>(()=>{}),fetch:(async()=>{requests++;return new Response('{}');}) as any,timeoutMs:80};
 const guard=<T,>(p:Promise<T>)=>Promise.race([p,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('consulta ficou pendurada')),1500))]);
 await assert.rejects(guard(queryB3('TAEE11','stock',stuck)),/^Error: B3 indisponível no momento\.$/);
 const outer=new AbortController();const pending=queryB3('TAEE11','stock',{...stuck,timeoutMs:10_000},outer.signal);
 setTimeout(()=>outer.abort(),20);
 await assert.rejects(guard(pending),(e:any)=>e?.name==='AbortError');
 assert.equal(requests,0,'sem token não chama o servidor');
});

test('cliente B3 (T-0021): conexão pendurada é cancelada pelo prazo e vira "B3 indisponível no momento."; o cancelamento externo continua sendo AbortError',async()=>{
 // Servidor falso que recebe a requisição e nunca responde.
 const hanging=new Set<import('node:http').ServerResponse>();
 const server=createServer((req,res)=>{hanging.add(res);req.resume();});
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',()=>r()));
 const port=(server.address() as any).port;
 const transport:B3Transport={endpoint:`http://127.0.0.1:${port}/functions/v1/valorum-b3`,apiKey:'chave-falsa',accessToken:async()=>'token-falso',timeoutMs:80};
 try{
  const started=Date.now();
  await assert.rejects(queryB3('TAEE11','stock',transport),/^Error: B3 indisponível no momento\.$/);
  assert.ok(Date.now()-started<5000,'cancelou pelo prazo, sem esperar a conexão');
  // Cabeçalhos chegam, mas o corpo fica pendurado: o prazo também cobre a leitura da resposta.
  const slowBody:B3Transport={...transport,fetch:(async(_u:any,init:any)=>new Response(new ReadableStream({start(c){init.signal.addEventListener('abort',()=>c.error(init.signal.reason));}}),{status:200})) as any};
  await assert.rejects(queryB3('TAEE11','stock',slowBody),/B3 indisponível no momento\./);
  // Desmontar o formulário (sinal externo) não é confundido com o prazo.
  const outer=new AbortController();
  const pending=queryB3('TAEE11','stock',{...transport,timeoutMs:10_000},outer.signal);
  setTimeout(()=>outer.abort(),20);
  await assert.rejects(pending,(e:any)=>e?.name==='AbortError');
  assert.equal(B3_TIMEOUT_MS,10_000);
 }finally{for(const r of hanging)r.destroy();server.close();}
});
