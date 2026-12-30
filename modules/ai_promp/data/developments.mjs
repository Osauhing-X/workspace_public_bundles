// Core supplies the authenticated owner and scoped package state.
const limits={scope:16,name:100,kind:32,id:64,version:64,description:400,integrationId:128,connections:10000};
const shape=(x,fields)=>Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,typeof x?.[k]==='string'?x[k].slice(0,n):'']));
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function handle({payload,actor}){
  if(actor?.source!=='local'||typeof actor.id!=='string')throw Error('Local owner access is required.');
  const {operation,body,state}=payload;
  const saved=Array.isArray(state?.developments)?state.developments:[];
  const rows=saved.filter(d=>d.owner===actor.id);
  if(operation==='read')return {result:{developments:rows.map(({key,revision,updatedAt,form})=>({key,revision,updatedAt,name:form.name,scope:form.scope,kind:form.kind})).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))}};
  if(operation!=='write'||typeof body?.key!=='string'||!uuid.test(body.key))throw Error('Invalid development request.');
  const previous=rows.find(d=>d.key===body.key);
  if(body.action==='open'){
    if(!previous)return {result:{error:'This development no longer exists.'}};
    const {key,revision,form,cards,children,exported,catalog,selected,sourceManifest,history}=previous;
    return {result:{development:{key,revision,form,cards,children,exported,catalog,selected,sourceManifest,history}}};
  }
  if(body.action!=='save')throw Error('Unknown development request.');
  if((previous?.revision??0)!==body.revision)return {result:{error:'This development was updated elsewhere. Reopen it before saving.'}};
  if(!previous&&saved.length>=80)return {result:{error:'The instance already holds 80 developments.'}};
  const form=shape(body.form,limits);
  if(!form.name.trim()||!['individual','bundle'].includes(form.scope))return {result:{error:'Enter a display name before saving.'}};
  const cards=(Array.isArray(body.cards)?body.cards:[]).slice(0,100).map((value,index)=>{
    const card=shape(value,{id:80,status:16,title:200,description:3000});
    if(!/^[a-z0-9-]+$/i.test(card.id))card.id='requirement-'+(index+1);
    if(!['requirements','progress','done'].includes(card.status))card.status='requirements';
    return card;
  });
  if(previous?.sourceManifest&&JSON.stringify(previous.sourceManifest)!==JSON.stringify(body.sourceManifest))
    return {result:{error:'Imported source changed. Re-import the original ZIP as a separate development.'}};
  const source=body.sourceManifest;
  const bundle=source?.developmentScope==='bundle';
  if(source&&bundle!==(form.scope==='bundle'))return {result:{error:'An imported development must keep its scope.'}};
  if(bundle&&(!Array.isArray(source.packages)||!source.packages.length||source.packages.some(row=>!row?.original||row.original.id!==row.id)))
    return {result:{error:'Missing original package settings. Re-import the original ZIP before saving.'}};
  const children=[];
  for(const x of (Array.isArray(body.children)?body.children:[]).slice(0,24)){
    const child=shape(x,{name:100,id:64,kind:32,version:64,integrationId:128});
    const row=bundle?source.packages.find(r=>r.id===child.id.trim()):null;
    child.originId=x?.originId??row?.id??'';
    if(row||child.originId){
      if(x?.kind==='integration'&&(x.service===true||x.runtime?.type==='node'&&x.runtime.background===true))child.kind='service';
      if(x?.integrationId===undefined&&typeof x?.integration_id==='string')child.integrationId=x.integration_id.slice(0,128);
      if(!row||child.originId!==row.id||row.kind!==child.kind||
         (row.original.integration_id&&row.original.integration_id!==child.integrationId))
        return {result:{error:'An existing package must keep its ID, type and integration ID.'}};
    }
    children.push(child);
  }
  const packageId=/^[a-z0-9][a-z0-9_.-]{0,127}$/i;
  const catalog=(Array.isArray(body.catalog)?body.catalog:[]).slice(0,100).map(p=>({...shape(p,{id:128,name:100,kind:32}),requires:(Array.isArray(p?.requires)?p.requires:[]).filter(s=>typeof s==='string'&&packageId.test(s)).slice(0,50)})).filter(p=>packageId.test(p.id)&&['application','module','service','integration','addon'].includes(p.kind));
  const selected=(Array.isArray(body.selected)?body.selected:[]).slice(0,100).filter(id=>catalog.some(p=>p.id===id));
  if(body.sourceManifest&&JSON.stringify(body.sourceManifest).length>=32000)return {result:{error:'Imported manifest details exceed the save limit. Keep the ZIP to preserve the original settings.'}};
  const sourceManifest=body.sourceManifest&&typeof body.sourceManifest==='object'&&!Array.isArray(body.sourceManifest)?body.sourceManifest:null;
  const history=Array.isArray(body.history)&&JSON.stringify(body.history).length<70000?body.history.slice(-5):[];
  const row={key:body.key,revision:(previous?.revision??0)+1,owner:actor.id,updatedAt:new Date().toISOString(),form,cards,children,catalog,selected,sourceManifest,history,exported:previous?.exported===true||body.exported===true};
  const next={developments:[...saved.filter(d=>d!==previous),row]};
  if(new TextEncoder().encode(JSON.stringify(next)).length>680000)return {result:{error:'Development storage is full. Export the ZIP to keep a copy.'}};
  return {state:next,result:{key:row.key,revision:row.revision,exported:row.exported}};
}
