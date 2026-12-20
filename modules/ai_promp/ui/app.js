(() => {
  'use strict';
  const g=globalThis.AIPrompt, el=id=>document.getElementById(id);
  const fields=['scope','name','kind','id','version','description','integrationId','connections'];
  let latest=null, old=null, history=[], idEdited=false;
  const slug=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,64).replace(/-$/,'');
  function option(value,label){const node=document.createElement('option');node.value=value;node.textContent=label;return node;}
  function kindOptions(sel){for(const k of Object.keys(g.types))sel.append(option(k,k[0].toUpperCase()+k.slice(1)));}
  function label(name,node){const n=document.createElement('label');n.append(name,node);return n;}
  function msg(s,err=false){el('status').textContent=s;el('status').classList.toggle('error',err);}
  function invalidate(){latest=null;el('download').disabled=el('copy').disabled=true;el('file-wrap').hidden=el('preview').hidden=true;}
  function layout(){
    const bundle=el('scope').value==='bundle';el('bundle').hidden=!bundle;
    document.querySelectorAll('[data-single]').forEach(x=>x.hidden=bundle);
    el('integration-field').hidden=bundle||el('kind').value!=='integration';
    if(bundle&&!el('children').children.length)child();
  }
  function input(value,maxLength=100){const n=document.createElement('input');n.value=value??'';n.maxLength=maxLength;return n;}
  function removeButton(wrapper,section){
    const button=document.createElement('button');button.type='button';button.textContent='Remove';
    button.addEventListener('click',()=>{wrapper.remove();invalidate();el(section==='cards'?'add-card':'add-child').focus();});
    return button;
  }
  function child(data={}){
    if(el('children').children.length>=24)return msg('A bundle can have at most 24 child packages.',true);
    const wrap=document.createElement('div');wrap.className='card';const grid=document.createElement('div');grid.className='fields';
    const name=input(data.name), id=input(data.id,64), version=input(data.version??'0.1.0',64), type=document.createElement('select'), integration=input(data.integration_id,128);
    kindOptions(type);type.value=Object.hasOwn(g.types,data.kind)?data.kind:'module';
    let custom=!!data.id;
    name.addEventListener('input',()=>{if(!custom)id.value=slug(name.value);});
    id.addEventListener('input',()=>custom=!!id.value);
    const i=label('Integration ID',integration);const show=()=>i.hidden=type.value!=='integration';show();type.addEventListener('change',show);
    grid.append(label('Name',name),label('ID',id),label('Type',type),label('Version',version),i);
    wrap.append(grid,removeButton(wrap,'children'));wrap.read=()=>({name:name.value,id:id.value,kind:type.value,version:version.value,integrationId:integration.value});el('children').append(wrap);
    return name;
  }
  function card(data={}){
    if(el('cards').children.length>=100)return msg('At most 100 requirements are supported.',true);
    const wrap=document.createElement('div');wrap.className='card';
    const title=input(data.title,200), description=document.createElement('textarea'), status=document.createElement('select');description.value=data.description??'';description.maxLength=3000;
    for(const [v,t] of [['requirements','Requirement'],['progress','In progress'],['done','Done']])status.append(option(v,t));
    if(['requirements','progress','done'].includes(data.status))status.value=data.status;
    const id=data.id??crypto.randomUUID?.()??'card-'+Date.now()+'-'+Math.random().toString(36).slice(2);
    wrap.append(label('Title',title),label('Description',description),label('Status',status),removeButton(wrap,'cards'));
    wrap.read=()=>({id,title:title.value,description:description.value,status:status.value});el('cards').append(wrap);return title;
  }
  function generate(){
    try{
      const data=Object.fromEntries(fields.map(id=>[id,el(id).value]));
      Object.assign(data,{mode:old?'existing':'new',previousManifest:old,history,cards:[...el('cards').children].map(n=>n.read()),children:[...el('children').children].map(n=>n.read())});
      latest=g.files(data);el('files').replaceChildren(...Object.keys(latest).map(k=>option(k,k)));el('file-wrap').hidden=el('preview').hidden=false;
      el('download').disabled=el('copy').disabled=false;
      show();msg('Development brief ready. Review the files before sharing.');
    }catch(e){invalidate();msg(e.message,true);}
  }
  function show(){if(latest)el('preview').textContent=latest[el('files').value]??'';}
  kindOptions(el('kind'));card();
  el('name').addEventListener('input',()=>{if(!idEdited)el('id').value=slug(el('name').value);});
  el('id').addEventListener('input',()=>idEdited=!!el('id').value);
  el('scope').addEventListener('change',layout);el('kind').addEventListener('change',layout);
  for(const event of ['input','change'])el('module').addEventListener(event,e=>{if(!['files','upload'].includes(e.target.id))invalidate();});
  el('add-card').onclick=()=>{card()?.focus();invalidate();};
  el('add-child').onclick=()=>{child()?.focus();invalidate();};
  el('files').onchange=show; el('generate').onclick=generate;
  el('download').onclick=()=>{
    if(!latest)return;
    try{const url=URL.createObjectURL(g.zip(latest));const a=document.createElement('a');a.href=url;a.download=(slug(el('name').value)||'workspace')+'-development.zip';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
    catch(e){msg(e.message,true);}
  };
  el('copy').onclick=async()=>{
    if(!latest)return;
    const text=latest['promp_and_api_endpoints.txt'];
    try{await navigator.clipboard.writeText(text);msg('Prompt copied.');}
    catch{el('files').value='promp_and_api_endpoints.txt';show();const range=document.createRange();range.selectNodeContents(el('preview'));const s=window.getSelection();s.removeAllRanges();s.addRange(range);msg('Prompt selected. Press Ctrl+C or Command+C to copy.');}
  };
  el('import').onclick=()=>el('upload').click();
  el('upload').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      const b=await g.importBrief(f);old=b.previousManifest;history=b.history;idEdited=true;
      el('scope').value=b.children?'bundle':'individual';el('scope').disabled=true;el('kind').disabled=!b.children;el('id').readOnly=!b.children;
      for(const field of ['name','id','kind','version','description'])if(typeof old[field]==='string')el(field).value=old[field];
      el('integrationId').value=old.integration_id??'';el('connections').value=b.connections;
      el('children').replaceChildren();b.children?.forEach(child);el('cards').replaceChildren();b.cards.forEach(card);if(!el('cards').children.length)card();
      el('mode').textContent='Updating a development brief';el('reset').hidden=false;layout();invalidate();msg('Development brief imported.');
    }catch(error){msg(error.message,true);}
  };
  el('reset').onclick=()=>{if(confirm('Start a new brief and discard the current unsaved changes?'))location.reload();};
  layout();
})();
