import test from 'node:test';
import assert from 'node:assert/strict';
import { lerValor, lerData, lerCsv, lerOfx, lerExtrato, doMes, aplicarNoMes, semRepetidas, decodificar } from '../src/lib/extrato';
import { csvDoMes, csvDoMesEmpresa, nomeArquivo, paraCsv } from '../src/lib/exportar';
import { contaSemLancamentos, comExemplo, mesDeExemplo } from '../src/lib/exemplo';
import { emptyMonthData, type MonthRecord } from '../src/lib/types';
import { emptyBizMonthData } from '../src/lib/bizTypes';

test('valores em formatos de banco', () => {
  assert.equal(lerValor('1.234,56'), 1234.56);
  assert.equal(lerValor('-1234.56'), -1234.56);
  assert.equal(lerValor('R$ 10,00'), 10);
  assert.equal(lerValor('(10,00)'), -10);
  assert.equal(lerValor('25,90-'), -25.9);
  assert.equal(lerValor('1.000.000'), 1000000);
  assert.equal(lerValor('abc'), null);
});

test('datas em formatos de banco', () => {
  assert.equal(lerData('31/12/2026'), '2026-12-31');
  assert.equal(lerData('2026-12-05'), '2026-12-05');
  assert.equal(lerData('05/01/27'), '2027-01-05');
  assert.equal(lerData('20261231120000[-3:BRT]'), '2026-12-31');
  assert.equal(lerData('32/12/2026'), null);
});

test('CSV com cabeçalho, ponto e vírgula, aspas e linhas ruins', () => {
  const csv = '\uFEFFData;Lançamento;Valor\n01/12/2026;"Mercado; centro";-150,30\n05/12/2026;Salário;6.200,00\nlixo;;\n10/12/2026;Zero;0';
  const r = lerCsv(csv);
  assert.deepEqual(r.transacoes, [
    { data: '2026-12-01', descricao: 'Mercado; centro', valor: -150.3 },
    { data: '2026-12-05', descricao: 'Salário', valor: 6200 },
  ]);
  assert.equal(r.ignoradas, 2);
});

test('CSV sem cabeçalho usa data, descrição, valor', () => {
  const r = lerCsv('2026-12-02,Padaria,-12.50\n2026-12-03,Pix recebido,100');
  assert.equal(r.transacoes.length, 2);
  assert.equal(r.transacoes[0].valor, -12.5);
});

test('OFX em SGML', () => {
  const ofx = 'OFXHEADER:100\n<OFX><BANKTRANLIST>\n<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>20261203120000[-3:BRT]\n<TRNAMT>-89.90\n<MEMO>Farmácia\n</STMTTRN>\n<STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20261205\n<TRNAMT>3000.00\n<NAME>Cliente X\n</STMTTRN>\n</BANKTRANLIST></OFX>';
  const r = lerOfx(ofx);
  assert.deepEqual(r.transacoes, [
    { data: '2026-12-03', descricao: 'Farmácia', valor: -89.9 },
    { data: '2026-12-05', descricao: 'Cliente X', valor: 3000 },
  ]);
  assert.equal(lerExtrato('extrato.ofx', ofx).transacoes.length, 2);
});

test('só entram as transações do mês aberto (chave antiga e nova)', () => {
  const t = [{ data: '2026-12-01', descricao: 'a', valor: 1 }, { data: '2027-01-02', descricao: 'b', valor: -2 }];
  assert.equal(doMes(t, 'dezembro').doMes.length, 1);
  assert.equal(doMes(t, 'dezembro').foraDoMes, 1);
  assert.equal(doMes(t, '2027-01').doMes[0].descricao, 'b');
});

test('aplicar: entradas e custos variáveis, valor real positivo, sem apagar o que existia', () => {
  const base = { ...emptyMonthData(), entradas: [{ id: 'x', item: 'Já tinha', previsto: 1, real: 1 }] };
  const d = aplicarNoMes(base, [{ data: '2026-12-01', descricao: 'Mercado', valor: -50 }, { data: '2026-12-02', descricao: 'Pix', valor: 70 }]);
  assert.equal(d.entradas.length, 2);
  assert.equal(d.entradas[1].real, 70);
  assert.equal(d.saidasVariaveis.at(-1)!.item, 'Mercado');
  assert.equal(d.saidasVariaveis.at(-1)!.real, 50);
});

test('exportar mês pessoal: CSV para Excel em português', () => {
  const d = { ...emptyMonthData(), entradas: [{ id: '1', item: 'Salário; principal', previsto: 1000, real: 1234.5 }] };
  const csv = csvDoMes('Dezembro de 2026', d);
  assert.ok(csv.startsWith('\uFEFFMês;Grupo;Item;Previsto (R$);Real (R$)\r\n'));
  assert.ok(csv.includes('Dezembro de 2026;Entradas;"Salário; principal";1000,00;1234,50'));
});

test('exportar mês da empresa', () => {
  const d = { ...emptyBizMonthData(), receber: [{ id: 'r', descricao: 'Cliente', valor: 500, prazo: 7 as const, recebido: false }] };
  const csv = csvDoMesEmpresa('Dezembro de 2026', d);
  assert.ok(csv.includes('A receber;Cliente;500,00;Em até 7 dias'));
  assert.equal(nomeArquivo('Valorum Dezembro de 2026 (empresa)'), 'valorum-dezembro-de-2026-empresa');
});

test('conta zerada e dados de exemplo', () => {
  const m = (d = emptyMonthData()): MonthRecord => ({ id: 'a', month_key: '2027-01', label: 'Janeiro', year: 2027, active: true, data: d });
  assert.equal(contaSemLancamentos([m(), m()]), true);
  assert.equal(contaSemLancamentos([m(mesDeExemplo(0))]), false);
  const ex = comExemplo([m(), m()]);
  assert.equal(ex[0].data.entradas[0].item, 'Salário');
  assert.ok(ex.every((x) => x.data.entradas.every((i) => i.id.startsWith('ex-'))));
});

test('importar o mesmo extrato de novo não duplica', () => {
  const t = [{ data: '2026-12-01', descricao: 'Mercado', valor: -50 }, { data: '2026-12-02', descricao: 'Pix', valor: 70 }];
  const d = aplicarNoMes(emptyMonthData(), t);
  const r = semRepetidas(d, [...t, { data: '2026-12-03', descricao: 'Mercado', valor: -50 }]);
  assert.equal(r.repetidas, 2);
  assert.equal(r.novas.length, 1);
});

// Ajustes do parecer da T-0059.
test('planilha neutraliza fórmulas vindas do extrato', () => {
  const csv = paraCsv([['=HYPERLINK("http://x")', '+1', '-2', '@SUM(A1)', '\tx', 'Normal']]);
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")";'+1;'-2;'@SUM(A1);'\tx;Normal`));
  assert.ok(paraCsv([[-50]]).includes('-50,00'), 'números negativos continuam números');
});

test('linhas de saldo não viram lançamento', () => {
  const r = lerCsv('Data;Lançamento;Valor\n01/12/2026;Saldo Anterior;5000,00\n02/12/2026;Pix recebido;100,00\n31/12/2026;S A L D O;5100,00');
  assert.equal(r.transacoes.length, 1);
  assert.equal(r.ignoradas, 2);
});

test('coluna D/C define o sinal', () => {
  const r = lerCsv('Data;Histórico;Valor;D/C\n05/12/2026;Mercado;150,00;D\n06/12/2026;Salário;3000,00;C');
  assert.deepEqual(r.transacoes.map((t) => t.valor), [-150, 3000]);
});

test('descrição não é a coluna "Data Lançamento"', () => {
  const r = lerCsv('Data Lançamento;Histórico;Valor\n05/12/2026;Farmácia;-30,00');
  assert.equal(r.transacoes[0].descricao, 'Farmácia');
});

test('OFX com milhar e vírgula decimal', () => {
  const r = lerOfx('<OFX><STMTTRN><DTPOSTED>20261205<TRNAMT>-1.234,56<MEMO>Aluguel</STMTTRN>');
  assert.equal(r.transacoes[0].valor, -1234.56);
});

test('data impossível e milhar sem decimal', () => {
  assert.equal(lerData('31/02/2026'), null);
  assert.equal(lerData('29/02/2028'), '2028-02-29');
  assert.equal(lerValor('1.234'), 1234);
  assert.equal(lerValor('1.5'), 1.5);
});

test('extrato em Windows-1252 mantém os acentos', () => {
  const bytes = new Uint8Array([0x46, 0x61, 0x72, 0x6d, 0xe1, 0x63, 0x69, 0x61]); // "Farmácia" em Windows-1252
  assert.equal(decodificar(bytes.buffer), 'Farmácia');
  assert.equal(decodificar(new TextEncoder().encode('Pão').buffer), 'Pão');
});
