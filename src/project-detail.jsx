import React, {useState} from 'react';
import {ProjectSettings} from './project-settings.jsx';

// The parent keeps the tasks/participants table and owns the shared projects query.
export function ProjectDetails(props) {
  return <ProjectDetailControls key={JSON.stringify([props.token,props.space.id])} {...props}/>;
}

function ProjectDetailControls({space,token,account,projects,projectId,onCloseProject}) {
  const [dialog,setDialog]=useState(null);
  const canCreate=space.role==='admin'&&!space.archived_at;
  const items=projects.data??[];
  const active=items.find(project=>String(project.id)===projectId);
  return <>
    {(canCreate||items.length>0)&&<div className="task-tools" role="group" aria-label="Fichas de proyectos">
      {canCreate&&<button type="button" aria-haspopup="dialog" onClick={()=>setDialog({})}>Nuevo proyecto</button>}
      {!onCloseProject&&items.map(project=><button type="button" key={project.id} aria-haspopup="dialog" onClick={()=>setDialog({project})}>
        Ver ficha de {project.display_name}
      </button>)}
    </div>}
    {(active||dialog)&&<ProjectSettings key={active?.id||dialog?.project?.id||'new'} {...{space,token,account}} project={active||dialog?.project} onClose={active?onCloseProject:()=>setDialog(null)}/>}
  </>;
}
