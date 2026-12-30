import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {preview} from 'vite';

test('la página pública distingue la disponibilidad del proceso y de la base de datos',async()=>{
  const server=await preview({preview:{port:0}});
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage();
    const unexpected=[];
    await page.route('**/v1/**',route=>{unexpected.push(route.request().url());return route.abort();});
    let ready=false;
    await page.route('**/health/live',route=>route.fulfill({json:{status:'ok'}}));
    await page.route('**/health/ready',route=>route.fulfill(ready?{json:{status:'ready'}}:{status:503,json:{error:{message:'No disponible'}}}));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/estado`);
    const apiStatus=page.getByRole('heading',{name:'Proceso de la API'}).locator('..');
    const database=page.getByRole('heading',{name:'Base de datos y esquema'}).locator('..');
    await apiStatus.getByText('Disponible',{exact:true}).waitFor();
    await database.getByText('No disponible',{exact:true}).waitFor();
    ready=true;
    await database.getByRole('button',{name:'Comprobar de nuevo'}).click();
    await database.getByText('Disponible',{exact:true}).waitFor();
    assert.deepEqual(unexpected,[]);
  } finally {await browser?.close();await new Promise(resolve=>server.httpServer.close(resolve));}
});
