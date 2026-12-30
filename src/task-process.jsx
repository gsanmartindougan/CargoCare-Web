import {useId,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {api,pagePath,projectPath,taskRequest} from './api.js';
import {Icon} from './icons.jsx';

const sameId=(left,right)=>left!=null&&right!=null&&String(left)===String(right);

async function readVersion(path,id,auth) {
  const visited=new Set();
  let after='';
  do {
    if (visited.has(after)) throw new Error('El servidor devolvió una página repetida.');
    visited.add(after);
    const page=await api(pagePath(`${path}/instruction-versions`,after,100),auth);
    const version=page.versions.find(item=>sameId(item.id,id));
    if (version) return version;
    after=page.next_cursor;
  } while (after);
  return null;
}

function ordered(items) {
  return [...(items||[])].sort((a,b)=>a.position-b.position);
}

function move(items,index,offset) {
  return items.map((item,i)=>i===index?items[index+offset]:i===index+offset?items[index]:item);
}

function MoveControls({items,index,kind,onChange}) {
  return <>
    <button type="button" className="icon-button" title="Subir" aria-label={`Subir ${kind} ${index+1}`} disabled={index===0} onClick={()=>onChange(move(items,index,-1))}><Icon name="up"/></button>
    <button type="button" className="icon-button" title="Bajar" aria-label={`Bajar ${kind} ${index+1}`} disabled={index===items.length-1} onClick={()=>onChange(move(items,index,1))}><Icon name="down"/></button>
  </>;
}

export function ProcessFields({phases,onChange,required=true}) {
  const total=phases.reduce((count,phase)=>count+phase.steps.length,0);
  const changePhase=(index,update)=>onChange(phases.map((phase,i)=>i===index?{...phase,...update}:phase));
  return <>
    {phases.map((phase,index)=>{
      const changeSteps=steps=>changePhase(index,{steps});
      return <fieldset key={phase.key} className="process-phase">
        <legend>Fase {index+1}</legend>
        <div className="process-row"><label>Título de la fase<input value={phase.title} required={required} maxLength={200} onChange={event=>changePhase(index,{title:event.target.value})}/></label>
        <div className="process-actions">
          <MoveControls items={phases} index={index} kind="fase" onChange={onChange}/>
          <button type="button" className="icon-button" title="Quitar fase" aria-label={`Quitar fase ${index+1}`} onClick={()=>onChange(phases.filter((_,i)=>i!==index))}><Icon name="trash"/></button>
        </div></div>
        {phase.steps.map((step,stepIndex)=><div key={step.key} className="process-row process-step">
          <label>Paso {stepIndex+1}<input value={step.title} required={required} maxLength={200} onChange={event=>changeSteps(phase.steps.map((item,i)=>i===stepIndex?{...item,title:event.target.value}:item))}/></label>
          <div className="process-actions">
            <MoveControls items={phase.steps} index={stepIndex} kind="paso" onChange={changeSteps}/>
            <button type="button" className="icon-button" title="Quitar paso" aria-label={`Quitar paso ${stepIndex+1}`} onClick={()=>changeSteps(phase.steps.filter((_,i)=>i!==stepIndex))}><Icon name="trash"/></button>
          </div>
        </div>)}
        <div className="task-tools"><button className="process-add" type="button" disabled={total>=200} onClick={()=>changeSteps([...phase.steps,{key:crypto.randomUUID(),title:'',completed:false}])}><Icon name="plus"/>Añadir paso</button></div>
      </fieldset>;
    })}
    <div className="task-tools"><button className="process-add" type="button" disabled={phases.length>=50||total>=200} onClick={()=>onChange([...phases,{key:crypto.randomUUID(),title:'',steps:[{key:crypto.randomUUID(),title:'',completed:false}]}])}><Icon name="plus"/>Añadir fase</button></div>
  </>;
}

function orderedProgress(steps) {
  let firstPending=-1;
  let lastCompleted=-1;
  for (const [index,step] of steps.entries()) {
    if (step.completed) lastCompleted=index;
    else if (firstPending===-1) firstPending=index;
  }
  return {firstPending,lastCompleted};
}

export function TaskProcess({task,space,token,ownRole}) {
  const client=useQueryClient();
  const heading=useId();
  const [draft,setDraft]=useState(null);
  const [notice,setNotice]=useState('');
  const [validation,setValidation]=useState('');
  const project=String(task.subject_id||'');
  const personal=!task.workspace_id&&!project&&task.created_by_user_id!=null;
  const path=personal?`/v1/tasks/${encodeURIComponent(task.id)}`:taskRequest(space.id,project,task.id);
  const detailKey=['task',space.id,project,task.id];
  const profile=client.getQueryData(['me'])?.user;
  const projectInfo=client.getQueryData(['projects',space.id])?.find(item=>sameId(item.id,project));
  const admin=!personal&&(task.workspace_role||space.role)==='admin';
  const creator=personal?sameId(task.created_by_user_id,profile?.id):sameId(task.created_by_membership_id,space.membership_id);
  const assigned=project?ownRole==='caregiver'&&(task.assigned_membership_ids||[task.assigned_membership_id]).some(id=>sameId(id,space.membership_id)):
    (task.assigned_user_ids||[]).some(id=>sameId(id,profile?.id));
  const writable=!space.archived_at&&!projectInfo?.archived_at;
  const canEditInstructions=writable&&!project&&(admin||creator);
  const canManage=writable&&(project?task.status==='pending'&&(admin||(space.kind==='personal'&&ownRole==='responsible')):admin||creator);
  const canCheck=writable&&(project?task.status==='pending'&&(canManage||assigned):admin||assigned);
  const phases=ordered(task.process?.phases).map(phase=>({...phase,steps:ordered(phase.steps)}));
  const steps=phases.flatMap(phase=>phase.steps);
  const completed=steps.filter(step=>step.completed).length;
  const {firstPending,lastCompleted}=orderedProgress(steps);
  // Scoped process replacement regenerates IDs and resets completion on the server.
  const canEditProcess=canManage&&(project||completed===0);
  const versionId=task.instruction_version_id;
  const version=useQuery({queryKey:['task-instruction-version',space.id,project,versionId],enabled:Boolean(project&&versionId),staleTime:Infinity,
    queryFn:({signal})=>readVersion(projectPath(space.id,project),versionId,{token,signal})});

  const save=useMutation({
    mutationFn:({suffix,body})=>api(`${path}/${suffix}`,{token,method:'PUT',body}),
    onSuccess:async(_,variables)=>{
      setDraft(null);
      setNotice(variables.message);
      await Promise.all([
        client.invalidateQueries({queryKey:detailKey}),
        client.invalidateQueries({queryKey:['tasks',space.id]}),
        client.invalidateQueries({queryKey:['activity',path]}),
      ]);
    },
    onError:async error=>{
      if (error.code==='revision_conflict') await client.invalidateQueries({queryKey:detailKey});
    },
  });

  function edit(type) {
    save.reset();setNotice('');setValidation('');
    setDraft(type==='instructions'?{type,revision:task.revision,content:task.scope_instructions||''}:
      {type,revision:task.revision,phases:phases.map(phase=>({...phase,key:phase.id,steps:phase.steps.map(step=>({...step,key:step.id}))}))});
  }

  function submit(event) {
    event.preventDefault();
    const expected_revision=draft.revision;
    if (draft.type==='instructions') {
      save.mutate({suffix:'instructions',body:{expected_revision,content:draft.content},message:'Instrucciones guardadas.'});
      return;
    }
    const input=draft.phases.map(phase=>({...(project&&phase.id?{id:phase.id}:{}),title:phase.title.trim(),steps:phase.steps.map(step=>({
      ...(project&&step.id?{id:step.id}:{}),title:step.title.trim(),completed:step.completed,
    }))}));
    const draftSteps=input.flatMap(phase=>phase.steps);
    if (input.some(phase=>!phase.title)||draftSteps.some(step=>!step.title)) {
      setValidation('Escribe un título para cada fase y cada paso.');
      return;
    }
    const {firstPending,lastCompleted}=orderedProgress(draftSteps);
    if (firstPending>=0&&firstPending<lastCompleted) {
      setValidation('Los pasos completados deben quedar antes de los pendientes.');
      return;
    }
    setValidation('');
    save.mutate({suffix:'process',body:{expected_revision,...(project?{phases:input}:{process:{phases:input}})},message:'Proceso guardado.'});
  }

  function toggle(step) {
    setNotice('');
    save.mutate({suffix:`process/steps/${encodeURIComponent(step.id)}`,body:{expected_revision:task.revision,completed:!step.completed},
      message:step.completed?'Paso reabierto.':'Paso completado.'});
  }

  const stale=draft&&draft.revision!==task.revision;
  const controls=(label,canSave)=><>
    {stale&&<p role="alert" className="error">La tarea ha cambiado. Cierra la edición y vuelve a abrirla para cargar los datos actuales.</p>}
    <div className="task-tools"><button type="submit" className="primary" disabled={save.isPending||stale||!canSave}>{label}</button>
      <button type="button" disabled={save.isPending} onClick={()=>{setDraft(null);setValidation('');save.reset();}}>Cancelar edición</button></div>
  </>;

  let stepIndex=-1;
  return <div className="process-area" aria-busy={save.isPending}>
    {(!project&&(task.scope_instructions||canEditInstructions)||project&&versionId)&&<section className="task-section" aria-labelledby={`${heading}-instructions`}>
      <h3 id={`${heading}-instructions`}>Instrucciones</h3>
      {project?(version.isPending?<p role="status">Cargando instrucciones…</p>:version.isError?<>
        <p className="error" role="alert">{version.error.message}</p><button type="button" onClick={()=>version.refetch()}>Reintentar</button>
      </>:version.data?<><p>Versión {version.data.version_number}</p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{version.data.content}</p></>:<p>No se encontró la versión vinculada a esta tarea.</p>):
        draft?.type==='instructions'?<form className="task-inline-form" onSubmit={submit}>
          <label>Instrucciones de la tarea<textarea value={draft.content} maxLength={100000} rows={5} disabled={save.isPending} onChange={event=>setDraft({...draft,content:event.target.value})}/></label>
          {controls('Guardar instrucciones',canEditInstructions)}
        </form>:<>
          {task.scope_instructions&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{task.scope_instructions}</p>}
          {canEditInstructions&&!draft&&<button type="button" disabled={save.isPending} onClick={()=>edit('instructions')}>{task.scope_instructions?'Editar instrucciones':'Añadir instrucciones'}</button>}
        </>}
    </section>}
    {(phases.length>0||canManage)&&<section className="task-section process-section" aria-labelledby={`${heading}-process`}>
      <h3 id={`${heading}-process`}>Proceso</h3>
      {draft?.type==='process'?<form className="task-inline-form" onSubmit={submit}>
        <fieldset className="process-editor" disabled={save.isPending}><ProcessFields phases={draft.phases} onChange={next=>{setDraft({...draft,phases:next});setValidation('');}}/></fieldset>
        {validation&&<p className="error" role="alert">{validation}</p>}
        {controls('Guardar proceso',canEditProcess)}
      </form>:<>
        {steps.length>0&&<div className="process-progress"><progress aria-label="Progreso del proceso" max={steps.length} value={completed}/><span role="status">{completed} de {steps.length} pasos completados</span></div>}
        {phases.map(phase=><div key={phase.id} className="assignment process-checklist">
          <h4 style={{overflowWrap:'anywhere'}}>{phase.title}</h4>
          {phase.steps.map(step=>{
            const index=++stepIndex;
            const available=step.completed?index===lastCompleted&&(!project?firstPending<0||firstPending>index:true):index===firstPending&&index>lastCompleted;
            return <label key={step.id} style={{overflowWrap:'anywhere'}}><input type="checkbox" checked={step.completed} disabled={!canCheck||!available||!!draft||save.isPending} onChange={()=>toggle(step)}/>{step.title}</label>;
          })}
        </div>)}
        {canEditProcess&&!draft&&<button type="button" className="icon-button task-icon" title={phases.length?'Editar proceso':'Añadir proceso'} aria-label={phases.length?'Editar proceso':'Añadir proceso'} disabled={save.isPending} onClick={()=>edit('process')}><Icon name={phases.length?'edit':'plus'}/></button>}
        {canManage&&!project&&completed>0&&<p>Reabre los pasos completados para editar el proceso sin perder el progreso.</p>}
      </>}
    </section>}
    {save.error&&<p role="alert" className="error">{save.error.message}</p>}
    {notice&&<p role="status" className="notice">{notice}</p>}
  </div>;
}
