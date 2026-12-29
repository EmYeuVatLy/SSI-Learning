import React from 'react';
import { Panel } from '../common/UiPrimitives';

export function PageHeader({title, description, actions}: {title:string;description?:React.ReactNode;actions?:React.ReactNode}) {
  return <header className="v4-page-head v4-strict-head"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="v4-strict-actions">{actions}</div>}</header>;
}
export function MetricCard({label, value, detail, icon, progress}: {label:string;value:React.ReactNode;detail:React.ReactNode;icon:React.ReactNode;progress?:number}) {
  return <Panel className="v4-metric v4-strict-metric"><div><span>{label}</span><i aria-hidden="true">{icon}</i></div><strong>{value}</strong><p>{detail}</p>{progress!=null&&<progress aria-label={label} max={100} value={Math.max(0,Math.min(100,progress))}/>}</Panel>;
}
export function PanelTitle({title,actions}: {title:React.ReactNode;actions?:React.ReactNode}) {
  return <div className="v4-strict-panel-title"><h2>{title}</h2>{actions&&<div className="v4-strict-actions">{actions}</div>}</div>;
}
export function Meter({value,label}: {value:number|null;label:string}) {
  return <div className="v4-strict-meter">{value != null && <progress aria-label={label} max={100} value={Math.max(0,Math.min(100,value))}/>}<strong>{value==null?'—':value+'%'}</strong></div>;
}
