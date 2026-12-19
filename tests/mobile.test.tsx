import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {JSDOM} from 'jsdom';
import MobileTable from '../src/mobile/MobileTable';
import {invitationFromUrl} from '../src/mobile/useNative';
test('cards preservam rótulos dinâmicos e valores das colunas',()=>{
 const html=renderToStaticMarkup(<MobileTable><thead><tr>{['Mês','Previsto','Real'].map(x=><th key={x}>{x}</th>)}<th/></tr></thead><tbody><tr><td>Outubro</td>{[100,80].map(n=><td key={n}>{n}</td>)}<td><button>Excluir</button></td></tr><tr><td colSpan={4}>Nenhum registro</td></tr></tbody></MobileTable>);
 const doc=new JSDOM(html).window.document;
 assert.deepEqual([...doc.querySelectorAll('tbody tr:first-child td')].map(c=>c.getAttribute('data-label')),['Mês','Previsto','Real','Ações']);
 assert.equal(doc.querySelector('tbody tr:last-child td')?.getAttribute('data-label'),'');
});
test('deep links rejeitam hosts, protocolos e códigos estranhos',()=>{
 const code='a'.repeat(64);assert.equal(invitationFromUrl('https://www.valorumdash.com.br/#invite='+code),code);
 for(const url of ['https://evil.test/#invite='+code,'http://www.valorumdash.com.br/#invite='+code,'https://www.valorumdash.com.br/#invite=bad','https://www.valorumdash.com.br/other#invite='+code])assert.equal(invitationFromUrl(url),'');
});
