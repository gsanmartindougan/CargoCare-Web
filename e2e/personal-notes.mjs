import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer as createHttpServer} from 'node:http';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const entry = '/personal-notes-fixture.jsx';
const root = '/v1/notes';
const token = 'personal-notes-fixture';

test('personal notes and nested folders use the account-scoped Go CRUD contracts', async () => {
  const server = await createServer({configFile:false,server:{middlewareMode:true,watch:null,ws:false,hmr:false},
    optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},plugins:[{
    name:'personal-notes-fixture',
    resolveId(id) { if(id===entry) return id; },
    load(id) { if(id===entry) return `import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {PersonalNotes} from '/src/personal-notes.jsx';
      import styles from '/src/styles.css?raw';
      const style = document.createElement('style');
      style.textContent = styles;
      document.head.append(style);
      createRoot(document.querySelector('#root')).render(<PersonalNotes token=${JSON.stringify(token)} account={{id:'41'}}/>);`; }
  }]});
  const http = createHttpServer(server.middlewares);
  let browser;
  try {
    http.listen(0,'127.0.0.1');
    await once(http,'listening');
    const base = `http://127.0.0.1:${http.address().port}`;
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page = await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(4500);
    const errors=[], unexpected=[], writes=[], pages=[];
    const folders=[{id:'10',name:'Casa',parent_folder_id:null},{id:'12',name:'Jardín',parent_folder_id:'10'}];
    const notes=[{id:'20',title:'Lista',content_markdown:'## Lista',folder_id:null},{id:'22',title:'Semillas',content_markdown:'<script>not executable</script>',folder_id:'12'}];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/fixture-notes',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="${entry}"></script>`}));
    await page.route('**/v1/**',async route=>{
      const req=route.request(), url=new URL(req.url()), method=req.method();
      const json=(value,status=200)=>route.fulfill({json:value,status});
      const match=url.pathname.match(/^\/v1\/notes(\/folders)?(?:\/(\d+))?$/);
      if(match&&req.headers().authorization===`Bearer ${token}`) {
        const [,folderPath,id]=match;
        const [items,key,field]=folderPath?[folders,'folders','folder']:[notes,'notes','note'];
        const item=items.find(row=>row.id===id);
        if(method==='GET'&&!id&&url.searchParams.get('limit')==='100') {
          const after=url.searchParams.get('after');
          pages.push([key,after]);
          const remaining=after?items.slice(items.findIndex(row=>row.id===after)+1):items;
          return json({[key]:remaining.slice(0,1),next_cursor:remaining.length>1?remaining[0].id:null});
        }
        if(method==='GET'&&!folderPath&&item) return json({note:item});
        if(method!=='GET') {
          const body=req.postDataJSON();
          writes.push([method,url.pathname,body]);
          if(method==='POST'&&!id) {
            if(folderPath&&folders.some(row=>row.name===body.name&&row.parent_folder_id===body.parent_folder_id)) return json({error:{code:'folder_name_exists',message:'Ya existe una carpeta con ese nombre'}},409);
            const created={id:folderPath?'13':'23',...body};
            items.push(created);return json({[field]:created},201);
          }
          if(method==='PATCH'&&item) {Object.assign(item,body);return json({[field]:item});}
          if(method==='DELETE'&&item) {
            if(folderPath) {
              for(const child of folders) if(child.parent_folder_id===id) child.parent_folder_id=item.parent_folder_id;
              for(const note of notes) if(note.folder_id===id) note.folder_id=item.parent_folder_id;
            }
            items.splice(items.indexOf(item),1);return route.fulfill({status:204});
          }
        }
      }
      unexpected.push(`${method} ${url.pathname}${url.search}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    const button=name=>page.getByRole('button',{name,exact:true});
    const label=name=>page.getByLabel(name,{exact:true});
    const text=value=>page.getByText(value,{exact:true});
    const save=()=>button('Guardar').click();
    const remove=async(name)=>{await button(name).click();await button('Confirmar eliminación').click();};
    await page.goto(`${base}/fixture-notes`);
    await page.getByRole('heading',{name:'Notas personales'}).waitFor();
    await button('Semillas').waitFor();
    assert.ok(pages.some(([k,a])=>k==='notes'&&a==='20'));
    assert.ok(pages.some(([k,a])=>k==='folders'&&a==='10'));
    await label('Mostrar notas').selectOption('unfiled');
    assert.equal(await button('Semillas').count(),0);
    await label('Mostrar notas').selectOption('12');
    await button('Semillas').click();
    await text('<script>not executable</script>').waitFor();
    await button('Cerrar nota').click();
    await button('Nueva carpeta').click();
    await label('Nombre').fill('Jardín');
    await label('Carpeta superior').selectOption('10');
    await save();
    await page.getByRole('alert').getByText('Ya existe una carpeta con ese nombre').waitFor();
    assert.equal(await label('Nombre').inputValue(),'Jardín');
    await label('Nombre').fill('Herramientas');
    await save();
    await button('Editar carpeta Herramientas').click();
    await label('Nombre').fill('Utensilios');
    await label('Carpeta superior').selectOption('12');
    await save();
    await button('Editar carpeta Utensilios').waitFor();
    await button('Editar carpeta Casa').click();
    assert.deepEqual(await label('Carpeta superior').locator('option').evaluateAll(options=>options.map(option=>option.value)),['']);
    await button('Cancelar').click();
    await label('Mostrar notas').selectOption('13');
    await button('Nueva nota').click();
    await label('Título').fill('Inventario');
    await label('Contenido Markdown').fill('# Inventario\n\n- Rastrillo  ');
    await save();
    await button('Inventario').click();
    await button('Editar nota').click();
    await label('Título').fill('Inventario actualizado');
    await label('Carpeta').selectOption('');
    await save();
    await label('Mostrar notas').selectOption('unfiled');
    await button('Inventario actualizado').waitFor();
    await remove('Eliminar carpeta Jardín');
    await label('Mostrar notas').selectOption('10');
    await button('Semillas').waitFor();
    assert.match(await label('Mostrar notas').locator('option[value="13"]').textContent(),/Casa\s*\/\s*Utensilios/);
    await label('Mostrar notas').selectOption('unfiled');
    await button('Inventario actualizado').click();
    await remove('Eliminar nota');
    await text('Nota eliminada.').waitFor();
    await label('Mostrar notas').waitFor();
    await button('Lista').waitFor();
    assert.equal(await button('Inventario actualizado').count(),0);
    assert.deepEqual(writes,[
      ['POST',`${root}/folders`,{name:'Jardín',parent_folder_id:'10'}],
      ['POST',`${root}/folders`,{name:'Herramientas',parent_folder_id:'10'}],
      ['PATCH',`${root}/folders/13`,{name:'Utensilios',parent_folder_id:'12'}],
      ['POST',root,{title:'Inventario',content_markdown:'# Inventario\n\n- Rastrillo  ',folder_id:'13'}],
      ['PATCH',`${root}/23`,{title:'Inventario actualizado',folder_id:null}],
      ['DELETE',`${root}/folders/12`,null],
      ['DELETE',`${root}/23`,null],
    ]);
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  } finally {
    await browser?.close();
    await Promise.all([server.close(),new Promise(resolve=>http.close(resolve))]);
  }
});
