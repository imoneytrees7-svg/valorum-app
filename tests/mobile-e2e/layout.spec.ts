import {test,expect,type Page} from '@playwright/test';
async function fits(page:Page){
 const failures=await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('body *')].filter(el=>{const r=el.getBoundingClientRect();const c=getComputedStyle(el);return r.width>1&&r.height>1&&c.position!=='absolute'&&((r.right>innerWidth+1||r.left< -1)||(el.scrollWidth>el.clientWidth+1&&['auto','scroll'].includes(c.overflowX)));}).map(el=>el.tagName+'.'+el.className));
 expect(failures).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}
for(const width of [320,360,375,390,430])test(`mobile ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.route('https://**.supabase.co/**',r=>r.abort());
 await page.goto('/tests/mobile-harness.html');
 await expect(page.getByRole('navigation',{name:'Navegação principal'})).toBeVisible();
 await fits(page);
 await page.getByRole('button',{name:'Meses',exact:true}).click();
 await page.getByLabel('Mês',{exact:true}).selectOption({label:'Setembro de 2026'});
 await expect(page.getByRole('table').first()).toBeVisible();await fits(page);
 await page.getByRole('button',{name:'Projeções',exact:true}).click();await fits(page);
 await page.getByRole('button',{name:'Conta',exact:true}).click();await page.getByLabel('Ambiente').selectOption('empresarial');await page.getByRole('button',{name:'Fechar',exact:true}).click();await fits(page);
});
