import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createServer as httpServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const path='/v1/workspaces/11/subjects/3';
const endpoint=`${path}/attachments`;
const entry=`import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {ProjectSettings} from '/src/project-settings.jsx';
import {LinkedTaskNotes} from '/src/task-history.jsx';
const token='fixture',space={id:'11',kind:'business',role:'admin',membership_id:'7'};
const standalone=location.search.includes('standalone');
createRoot(document.querySelector('#root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
  {standalone?<ProjectSettings {...{space,token}} project={{id:'3'}} onClose={()=>{}}/>:
    <LinkedTaskNotes subjectPath='${path}' project='3' taskId='55' canWrite {...{space,token}} onSaved={()=>{}}/>}
</QueryClientProvider>);`;

test('note and incident files are isolated and uploads are read back in task and project notes',async()=>{
  const cacheDir=await mkdtemp(join(tmpdir(),'note-attachments-'));
  const vite=await createServer({configFile:false,cacheDir,esbuild:{jsx:'automatic'},plugins:[{name:'fixture',resolveId:id=>id==='/note-attachments-entry.jsx'?id:null,load:id=>id==='/note-attachments-entry.jsx'?entry:null}],
    optimizeDeps:{noDiscovery:true,include:['react','react/jsx-dev-runtime','react-dom/client','@tanstack/react-query']},
    server:{middlewareMode:true,ws:false},appType:'custom'});
  const server=httpServer((req,res)=>{
    if(req.url.startsWith('/attachment-fixture')) { res.setHeader('content-type','text/html');res.end('<div id="root"></div><script type="module" src="/note-attachments-entry.jsx"></script>'); }
    else vite.middlewares(req,res,()=>{res.writeHead(404);res.end();});
  });
  let browser;
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    for(const standalone of [false,true]) {
      const page=await browser.newPage({acceptDownloads:true});
      page.setDefaultTimeout(4000);
      const note={id:standalone?'91':'92',root_note_id:'70',task_id:standalone?null:'55',kind:'incident',body:'Nota fixture',incident_case:{id:'81',status:'open'}};
      const expected={care_note_id:note.id,incident_case_id:'81'};
      const files=new Map(), unexpected=[], seen=[];
      page.on('pageerror',error=>unexpected.push(error.message));
      await page.route('**/v1/**',async route=>{
        const req=route.request(), url=new URL(req.url()), method=req.method();
        const json=(value,status=200)=>route.fulfill({json:value,status});
        if(req.headers().authorization==='Bearer fixture') {
          if(method==='GET'&&url.pathname===path) return json({subject:{id:'3',display_name:'Proyecto fixture',kind:'person'}});
          if(method==='GET'&&url.pathname===`${path}/instructions`) return json({current_version:null});
          if(method==='GET'&&url.pathname===`${path}/notes`&&url.searchParams.get('task_id')===note.task_id) return json({notes:[note],next_cursor:null});
          if(url.pathname===endpoint) {
            const scope=Object.keys(expected).find(key=>url.searchParams.get(key)===expected[key]);
            const keys=[...url.searchParams.keys()].sort().join(',');
            if(scope&&method==='GET'&&[`${scope},limit`,`after,${scope},limit`].includes(keys)) {
              const incident=scope==='incident_case_id';
              const after=url.searchParams.get('after');
              seen.push([scope,after]);
              return json({attachments:after?[{id:'400',filename:'Anterior.pdf',size_bytes:10}]:[files.get(scope)].filter(Boolean),next_cursor:incident&&!after?'cursor|400':null,can_upload:!incident||standalone,can_delete_others:false});
            }
            if((scope==='care_note_id'||standalone&&scope==='incident_case_id')&&method==='POST'&&keys===[scope,'client_request_id'].sort().join(',')&&/^[\da-f-]{36}$/.test(url.searchParams.get('client_request_id'))) {
              const isNote=scope==='care_note_id',filename=isNote?'Nota.pdf':'Incidencia.pdf';
              if (!req.postData()?.includes(`name="file"; filename="${filename}"`)) return json({error:{message:'Multipart inválido'}},422);
              const attachment={id:isNote?'401':'402',filename,size_bytes:14,uploader_membership_id:'7'};
              files.set(scope,attachment);return json({attachment},201);
            }
          }
          if(method==='GET'&&url.pathname===`${endpoint}/401/content`&&!url.search&&files.has('care_note_id')) return route.fulfill({contentType:'application/pdf',body:'%PDF-1.4 fixture'});
          if(method==='POST'&&url.pathname===`${endpoint}/401/delete`&&!url.search&&files.delete('care_note_id')) return json({status:'deleted'});
        }
        unexpected.push(`${method} ${url.pathname}${url.search}`);return json({error:{message:'Ruta inesperada'}},500);
      });
      await page.goto(`http://127.0.0.1:${server.address().port}/attachment-fixture${standalone?'?standalone':''}`);
      await page.getByText(`Notas e incidencias ${standalone?'del proyecto':'de la tarea'}`,{exact:true}).click();
      await page.getByText('Archivos de la nota',{exact:true}).click();
      const noteFiles=page.getByRole('region',{name:'Archivos de la nota'});
      await noteFiles.getByText('No hay archivos adjuntos.').waitFor();
      await noteFiles.getByLabel('Archivo',{exact:true}).setInputFiles({name:'Nota.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 test!')});
      await noteFiles.getByRole('button',{name:'Subir archivo'}).click();
      const downloadButton=noteFiles.getByRole('button',{name:'Descargar Nota.pdf'});
      await downloadButton.waitFor();
      const [download]=await Promise.all([page.waitForEvent('download'),downloadButton.click()]);
      assert.equal(download.suggestedFilename(),'Nota.pdf');
      await page.getByText('Archivos de la incidencia',{exact:true}).click();
      const incidentFiles=page.getByRole('region',{name:'Archivos de la incidencia'});
      await incidentFiles.getByRole('button',{name:'Cargar más archivos'}).click();
      await incidentFiles.getByText('Anterior.pdf').waitFor();
      if(standalone) {
        await incidentFiles.getByLabel('Archivo',{exact:true}).setInputFiles({name:'Incidencia.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 test!')});
        await incidentFiles.getByRole('button',{name:'Subir archivo'}).click();
        await incidentFiles.getByText('Incidencia.pdf',{exact:true}).waitFor();
        assert.equal(await noteFiles.getByText('Incidencia.pdf',{exact:true}).count(),0);
      } else {
        assert.equal(await incidentFiles.getByRole('button',{name:'Subir archivo'}).count(),0);
      }
      assert.equal(await incidentFiles.getByText('Nota.pdf').count(),0);
      page.once('dialog',prompt=>prompt.accept());
      await noteFiles.getByRole('button',{name:'Eliminar Nota.pdf'}).click();
      await noteFiles.getByText('No hay archivos adjuntos.').waitFor();
      assert.ok(seen.some(([scope,after])=>scope==='incident_case_id'&&after==='cursor|400'));
      assert.deepEqual(unexpected,[]);
      await page.close();
    }
  } finally {
    await browser?.close();
    server.close();
    await vite.close();
    await rm(cacheDir,{recursive:true,force:true});
  }
});
