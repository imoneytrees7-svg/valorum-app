import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 associateInstallment,cardUsage,cardsForMonth,isActiveCard,newCard,patchCardInstallment,unassignedInstallments,upsertCard,validateBackupCards,validateCards,type CreditCard,
} from '../src/lib/cards';
import {moveCardInstallments,projectInstallments} from '../src/lib/installments';
import {addQuickEntry,monthForDate} from '../src/lib/navigation';
import {defaultDataForMonth,type LineItem,type MonthRecord} from '../src/lib/types';

const month=(key:string):MonthRecord=>({id:key,month_key:key,label:key,year:Number(key.slice(0,4)),active:true,data:defaultDataForMonth(key,true)});
const card=(over:Partial<CreditCard>={}):CreditCard=>({...newCard('c1'),name:'Principal',limit:5000,...over});

test('validação de cartões: regras e mensagens da produção',()=>{
 assert.doesNotThrow(()=>validateCards([]));
 assert.doesNotThrow(()=>validateCards([card(),card({id:'c2',name:'Reserva',last4:'',limit:0,color:'gold',paused:true})]));
 assert.doesNotThrow(()=>validateCards([card({name:'x'.repeat(100),last4:'1234',limit:1e12})]));
 for(const bad of [null,{},'[]',Array.from({length:51},(_,i)=>card({id:'c'+i}))])assert.throws(()=>validateCards(bad),/^Error: Cartões inválidos\.$/);
 const invalid:Partial<CreditCard>[]=[
  {id:''},{name:'   '},{name:'x'.repeat(101)},{last4:'12a'},{last4:'12345'},{limit:-1},{limit:Number.NaN},{limit:1e12+1},
  {closingDay:0},{closingDay:32},{closingDay:1.5},{dueDay:0},{dueDay:32},{paused:'não' as unknown as boolean},{color:'red' as CreditCard['color']},
 ];
 for(const over of invalid)assert.throws(()=>validateCards([card(over)]),/^Error: Dados do cartão inválidos\.$/,JSON.stringify(over));
 assert.throws(()=>validateCards([card(),card()]),/Dados do cartão inválidos/,'id duplicado');
});

test('fechamento e vencimento: padrões, limites 1 a 31 e a parcela fica no mês da data informada',()=>{
 const blank=newCard('n1');
 assert.deepEqual({closingDay:blank.closingDay,dueDay:blank.dueDay,paused:blank.paused,color:blank.color,limit:blank.limit},{closingDay:1,dueDay:10,paused:false,color:'navy',limit:0});
 assert.throws(()=>upsertCard([],blank),/Dados do cartão inválidos/,'apelido obrigatório');
 const edge=upsertCard([],card({closingDay:31,dueDay:1}));
 assert.equal(edge[0].closingDay,31);assert.equal(edge[0].dueDay,1);
 assert.throws(()=>upsertCard(edge,card({closingDay:32})),/Dados do cartão inválidos/);
 assert.throws(()=>upsertCard(edge,card({dueDay:0})),/Dados do cartão inválidos/);
 // Edição substitui pelo id; inclusão acrescenta.
 assert.deepEqual(upsertCard(edge,card({name:'Novo nome'})).map(c=>c.name),['Novo nome']);
 assert.equal(upsertCard(edge,card({id:'c2'})).length,2);
 // A produção não move a compra para a fatura seguinte: compra no dia 20 com fechamento no dia 5 fica em outubro.
 const months=[month('2026-10'),month('2026-11')];
 const target=monthForDate(months,'2026-10-20')!;
 assert.equal(target.month_key,'2026-10');
 const added=addQuickEntry(target.data,{id:'p1',description:'Geladeira',amount:300,kind:'expense',category:'variable',date:'2026-10-20',cardId:'c1',installments:3});
 assert.equal(added.block,'parcelamentos');
 assert.equal(projectInstallments([{...target,data:added.data},months[1]])[1].data.parcelamentos[0].parcelaAtual,2);
});

test('cartões vigentes: lista do mês ou a do mês anterior mais recente',()=>{
 const feb=month('2027-02'),mar=month('2027-03'),apr=month('2027-04'),may=month('2027-05');
 mar.data.creditCards=[card()];may.data.creditCards=[];
 const all=[may,apr,feb,mar];
 assert.deepEqual(cardsForMonth(all,'2027-02'),[]);
 assert.deepEqual(cardsForMonth(all,'2027-03').map(c=>c.id),['c1']);
 assert.deepEqual(cardsForMonth(all,'2027-04').map(c=>c.id),['c1']);
 // T-0025: lista vazia conta como "sem lista" e não esconde o cartão do mês anterior.
 assert.deepEqual(cardsForMonth(all,'2027-05').map(c=>c.id),['c1']);
 // T-0021 (T-0016 MENOR 3): valor que não é lista (vindo da sincronização ou da importação legada) vira [].
 const bad=month('2027-06');(bad.data as any).creditCards='x';
 assert.deepEqual(cardsForMonth([...all,bad],'2027-06'),[]);
 (bad.data as any).creditCards={id:'c1'};
 assert.deepEqual(cardsForMonth([...all,bad],'2027-07'),[]);
 assert.deepEqual(cardsForMonth(null as any,'2027-03'),[]);
 assert.equal(isActiveCard([card()],'c1'),true);
 assert.equal(isActiveCard([card({paused:true})],'c1'),false);
 assert.equal(isActiveCard([card()],undefined),false);
 assert.equal(isActiveCard([card()],'outro'),false);
});

test('compra parcelada no cartão atravessa a virada do ano com valor em Previsto e cartão preservado',()=>{
 const oct=month('2026-10');
 const {data}=addQuickEntry(oct.data,{id:'tv',description:'Televisão',amount:250,kind:'expense',category:'variable',date:'2026-10-03',cardId:'c1',installments:5});
 const out=projectInstallments([{...oct,data},month('2026-11')]);
 assert.deepEqual(out.map(m=>m.month_key),['2026-10','2026-11','2026-12','2027-01','2027-02']);
 const rows=out.map(m=>m.data.parcelamentos.find(r=>r.item==='Televisão')!);
 assert.deepEqual(rows.map(r=>[r.parcelasRestantes,r.parcelaAtual,r.totalParcelas]),[[5,1,5],[4,2,5],[3,3,5],[2,4,5],[1,5,5]]);
 for(const r of rows){assert.equal(r.cardId,'c1');assert.equal(r.previsto,250);assert.equal(r.real,0);assert.equal(r.pago,false);}
 assert.equal(cardUsage(out[2].data,card()).total,250);
 assert.equal(projectInstallments(out.slice(0,1)).length,5);
 assert.deepEqual(projectInstallments(out),out,'projeção estável');
});

test('compra no cartão com Real repete o Real; cópia paga guarda o valor pago',()=>{
 const jan=month('2027-01');
 jan.data.parcelamentos=[{id:'cp',item:'Curso',previsto:0,real:90,cardId:'c1',cardPurchase:true,parcelasRestantes:3,parcelaAtual:1,totalParcelas:3}];
 const out=projectInstallments([jan]);
 assert.deepEqual(out.map(m=>[m.data.parcelamentos[0].real,m.data.parcelamentos[0].previsto]),[[90,0],[90,90],[90,90]]);
 out[1].data.parcelamentos[0]={...out[1].data.parcelamentos[0],real:85,pago:true};
 const again=projectInstallments(out);
 assert.equal(again[1].data.parcelamentos[0].real,85);assert.equal(again[1].data.parcelamentos[0].pago,true);
 assert.equal(again[2].data.parcelamentos[0].real,90);
 // Cópia não paga de compra no cartão não é guardada à parte: não duplica quando a série termina antes.
 again[0].data.parcelamentos[0]={...again[0].data.parcelamentos[0],parcelasRestantes:2};
 assert.equal(projectInstallments(again)[2].data.parcelamentos.length,0);
});

test('compras com o mesmo nome em cartões não se anulam; sem cartão o nome continua substituindo',()=>{
 const jan=month('2027-01'),feb=month('2027-02');
 jan.data.parcelamentos=[{id:'a',item:'Mercado',previsto:100,real:0,cardId:'c1',parcelasRestantes:3}];
 feb.data.parcelamentos=[{id:'b',item:'Mercado',previsto:40,real:0,cardId:'c2',parcelasRestantes:2}];
 const out=projectInstallments([jan,feb]);
 assert.deepEqual(out[1].data.parcelamentos.map(r=>[r.cardId,r.previsto]).sort(),[['c1',100],['c2',40]]);
 assert.equal(out[2].data.parcelamentos.length,2);
 const plain1=month('2027-01'),plain2=month('2027-02');
 plain1.data.parcelamentos=[{id:'a',item:'Mercado',previsto:100,real:0,parcelasRestantes:3}];
 plain2.data.parcelamentos=[{id:'b',item:'Mercado',previsto:40,real:0,parcelasRestantes:2}];
 assert.deepEqual(projectInstallments([plain1,plain2])[2].data.parcelamentos.map(r=>r.previsto),[40]);
});

test('compatibilidade: parcela no cartão gravada em Custos variáveis vira compra parcelada',()=>{
 const m=month('2026-11');
 m.data.saidasVariaveis=[...m.data.saidasVariaveis,{id:'v1',item:'Fone',previsto:0,real:60,cardId:'c1',parcelasRestantes:2},{id:'v2',item:'Avulso',previsto:0,real:10,cardId:'c1'}];
 const [moved]=moveCardInstallments([m]);
 assert.ok(!moved.data.saidasVariaveis.some(r=>r.id==='v1'));
 assert.ok(moved.data.saidasVariaveis.some(r=>r.id==='v2'),'sem parcelas fica onde está');
 const row=moved.data.parcelamentos.find(r=>r.id==='v1')!;
 assert.equal(row.cardPurchase,true);assert.equal(row.installmentSeries,'variable:2026-11:v1');
 assert.deepEqual(moveCardInstallments([moved]),[moved],'idempotente');
 const out=projectInstallments([m]);
 assert.equal(out[1].data.parcelamentos[0].real,60);assert.equal(out[1].data.parcelamentos[0].parcelasRestantes,1);
});

test('uso do cartão, compras sem cartão e associação sem criar despesa',()=>{
 const data=month('2027-01').data;
 data.parcelamentos=[
  {id:'a',item:'TV',previsto:200,real:0,cardId:'c1',parcelasRestantes:2,pago:true},
  {id:'b',item:'Sofá',previsto:100,real:120,cardId:'c1',parcelasRestantes:1},
  {id:'c',item:'Bike',previsto:80,real:0,parcelasRestantes:4},
  {id:'d',item:'',previsto:0,real:0},
 ];
 const use=cardUsage(data,card({limit:1000}));
 assert.deepEqual([use.rows.map(r=>r.id),use.total,use.paid,use.usage],[['a','b'],320,200,0.32]);
 assert.equal(cardUsage(data,card({limit:0})).usage,null);
 assert.deepEqual(unassignedInstallments(data).map(r=>r.id),['c']);
 const linked=associateInstallment(data,'c','c1');
 assert.equal(linked.parcelamentos.find(r=>r.id==='c')!.cardId,'c1');
 assert.equal(linked.parcelamentos.length,data.parcelamentos.length);
 assert.equal(linked.parcelamentos.find(r=>r.id==='c')!.previsto,80);
 // T-0025: associar não fixa no mês a lista herdada.
 assert.equal('creditCards' in linked,'creditCards' in data);assert.deepEqual(linked.creditCards,data.creditCards);
});

test('edição de compra parcelada com seletor de cartão',()=>{
 const row={id:'r',item:'Notebook',previsto:300,real:0,parcelasRestantes:0,parcelaAtual:0,totalParcelas:0,installmentGenerated:true};
 assert.deepEqual(
  (({parcelasRestantes,parcelaAtual,totalParcelas,cardId,installmentGenerated})=>({parcelasRestantes,parcelaAtual,totalParcelas,cardId,installmentGenerated}))(patchCardInstallment(row,{cardId:'c1'})),
  {parcelasRestantes:1,parcelaAtual:1,totalParcelas:1,cardId:'c1',installmentGenerated:false},
 );
 const onCard={...row,cardId:'c1'};
 assert.equal(patchCardInstallment(onCard,{real:50}).cardPurchase,true);
 assert.equal(patchCardInstallment(onCard,{real:0}).cardPurchase,undefined);
 assert.equal(patchCardInstallment({...onCard,cardPurchase:true},{real:0}).cardPurchase,true,'zerar o Real no cartão mantém a marca, como antes');
 assert.equal(patchCardInstallment(row,{real:0}).cardPurchase,undefined);
 assert.equal(patchCardInstallment({...row,parcelaAtual:3},{parcelasRestantes:4}).totalParcelas,6);
 assert.equal(patchCardInstallment(row,{pago:true}).installmentGenerated,true,'marcar pago não ancora a cópia');
 assert.equal(patchCardInstallment({...row,parcelasRestantes:2},{cardId:'c2'}).parcelasRestantes,2);
});

test('T-0022 F3: parcela sem cartão não vira compra no cartão e o Real não se repete',()=>{
 const jan=month('2027-01');
 const row=[{previsto:100},{parcelasRestantes:4},{real:100}].reduce<LineItem>((r,p)=>patchCardInstallment(r,p),{id:'s',item:'Sofá',previsto:0,real:0,parcelasRestantes:0,parcelaAtual:0,totalParcelas:0});
 assert.equal(row.cardPurchase,undefined);
 jan.data.parcelamentos=[row];
 const out=projectInstallments([jan]);
 assert.deepEqual(out.map(m=>[m.data.parcelamentos[0].real,m.data.parcelamentos[0].previsto]),[[100,100],[0,100],[0,100],[0,100]]);
 // Editar uma cópia continua transformando-a em âncora, sem marcar cartão.
 for(const patch of [{item:'Sofá novo'},{previsto:90},{parcelasRestantes:2},{real:100}]){
  const edited=patchCardInstallment(out[1].data.parcelamentos[0],patch);
  assert.equal(edited.installmentGenerated,false);assert.equal(edited.cardPurchase,undefined);
 }
 // Com cartão, a ordem não importa: Real e depois cartão, ou cartão e depois Real.
 assert.equal(patchCardInstallment(row,{cardId:'c1'}).cardPurchase,true);
 assert.equal(patchCardInstallment(patchCardInstallment({...row,real:0},{cardId:'c1'}),{real:100}).cardPurchase,true);
 assert.equal(patchCardInstallment(patchCardInstallment(row,{cardId:'c1'}),{cardId:undefined}).cardPurchase,undefined,'tirar o cartão tira a marca');
});

test('T-0022 F3: linha antiga marcada sem cartão fica como está até a pessoa editar Real ou cartão',()=>{
 const jan=month('2027-01');
 const old:LineItem={id:'o',item:'Sofá',previsto:100,real:100,cardPurchase:true,parcelasRestantes:3,parcelaAtual:1,totalParcelas:3};
 jan.data.parcelamentos=[old];
 assert.deepEqual(projectInstallments([jan]).map(m=>m.data.parcelamentos[0].real),[100,100,100],'dado gravado não é alterado');
 assert.equal(patchCardInstallment(old,{item:'Outro nome'}).cardPurchase,true);
 jan.data.parcelamentos=[patchCardInstallment(old,{real:100})];
 assert.deepEqual(projectInstallments([jan]).map(m=>m.data.parcelamentos[0].real),[100,0,0]);
});

test('backup: cartões inválidos em qualquer mês são recusados',()=>{
 assert.doesNotThrow(()=>validateBackupCards({tables:{months:[{data:{}},{data:{creditCards:[card()]}}]}}));
 assert.doesNotThrow(()=>validateBackupCards({}));
 assert.throws(()=>validateBackupCards({tables:{months:[{data:{creditCards:[card({closingDay:40})]}}]}}),/Dados do cartão inválidos/);
 assert.throws(()=>validateBackupCards({tables:{months:[{data:{creditCards:'x'}}]}}),/Cartões inválidos/);
});
