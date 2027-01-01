(() => {
  'use strict';
  const g=globalThis.AIPrompt, el=id=>document.getElementById(id);
  const fields=['scope','name','kind','id','version','description','integrationId','connections'];
  let latest=null, idEdited=false, board='requirements', key=null, revision=0, exported=false, listSequence=0, requestId=0, busy=false;
  let baseline='', nextSwitch=null, catalog=[], selected=new Set(), importedManifest=null, history=[]; const pending=new Map();
  const fileInfo={'promp_and_api_endpoints.txt':'AI instructions & API contracts','development_requirements.txt':'Requirements & revision history','source_types_code_structure.txt':'Source structure specification','manifest.json':'Development bundle descriptor','meta/manifest.json':'Package configuration','bundle_folder_structure.txt':'Bundle directory structure'};
  const statuses={requirements:'Requirements',progress:'In progress',done:'Done'};
  const slug=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,63).replace(/-$/,'');
  function newKey(){
    if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }
  function option(value,label){const node=document.createElement('option');node.value=value;node.textContent=label;return node;}
  function kindOptions(sel){for(const k of Object.keys(g.types))sel.append(option(k,k[0].toUpperCase()+k.slice(1)));}
  function label(name,node){const n=document.createElement('label');n.className='field';n.append(name,node);return n;}
  function clearNameError(){
    el('name-error').hidden=true;
    el('name').removeAttribute('aria-invalid');
    el('name').removeAttribute('aria-describedby');
  }
  function showNameError(message){
    msg('');
    const field=el('name'), error=el('name-error');
    error.textContent=message;
    error.hidden=false;
    field.setAttribute('aria-invalid','true');
    field.setAttribute('aria-describedby',error.id);
    field.focus();
    error.scrollIntoView({block:'nearest'});
  }
  el('name').addEventListener('input',()=>{
    if(el('name').value.trim())clearNameError();
  });
  function msg(s,err=false){el('status').textContent=s;el('status').classList.toggle('error',err);}
  function invalidate(){latest=null;summary();}
  function layout(){
    const bundle=el('scope').value==='bundle';el('bundle').hidden=el('bundle-help').hidden=!bundle;
    document.querySelectorAll('[data-single]').forEach(x=>x.hidden=bundle);
    document.querySelectorAll('[data-brief-layout]').forEach(x=>x.hidden=x.dataset.briefLayout!==(bundle?'bundle':'individual'));
    el('integration-field').hidden=bundle||!['integration','service'].includes(el('kind').value);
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
    const name=input(data.name), id=input(data.id,63), version=input(data.version??'0.1.0',64), type=document.createElement('select'), integration=input(data.integrationId??data.integration_id,128);
    kindOptions(type);type.value=Object.hasOwn(g.types,g.displayKind(data))?g.displayKind(data):'module';
    const originId=data.originId??(importedManifest?.packages?.some(row=>row.original&&row.id===data.id)?data.id:'');
    if(originId){
      id.readOnly=true;type.disabled=true;integration.readOnly=!!importedManifest?.packages?.find(row=>row.id===originId)?.original?.integration_id;
      const note=document.createElement('small');
      note.textContent='Imported package. To change its identity, remove it and add a package with a new ID.';
      wrap.append(note);
    }
    let custom=!!data.id;
    name.addEventListener('input',()=>{if(!originId&&!custom)id.value=slug(name.value);});
    id.addEventListener('input',()=>custom=!!id.value);
    const i=label('Integration ID',integration);const show=()=>i.hidden=!['integration','service'].includes(type.value);show();type.addEventListener('change',show);
    grid.append(label('Name',name),label('ID',id),label('Type',type),label('Version',version),i);
    wrap.append(grid,removeButton(wrap,'children'));wrap.read=()=>({originId,name:name.value,id:id.value,kind:type.value,version:version.value,integrationId:integration.value});el('children').append(wrap);
    return name;
  }
  function card(data={}){
    if(el('cards').children.length>=100)return msg('At most 100 requirements are supported.',true);
    const wrap=document.createElement('details');wrap.className='req-card';
    const title=input(data.title,200), description=document.createElement('textarea'), status=document.createElement('select');description.value=data.description??'';description.maxLength=3000;
    for(const [v,t] of Object.entries(statuses))status.append(option(v,t));
    if(Object.hasOwn(statuses,data.status))status.value=data.status;
    const id=data.id??crypto.randomUUID?.()??'card-'+Date.now()+'-'+Math.random().toString(36).slice(2);
    const head=document.createElement('summary'), arrow=document.createElement('span'), titleText=document.createElement('span');
    arrow.className='req-toggle';arrow.setAttribute('aria-hidden','true');
    titleText.className='req-card-title';titleText.textContent=title.value||'Untitled requirement';
    const editor=document.createElement('div');editor.className='req-card-editor';const actions=document.createElement('div');actions.className='req-actions';
    const remove=removeButton(wrap,'cards');remove.addEventListener('click',drawBoards);
    actions.append(label('Status',status),remove);editor.append(label('Title',title),label('Description',description),actions);
    head.append(arrow,titleText);wrap.append(head,editor);
    wrap.draggable=true;wrap.addEventListener('dragstart',e=>e.dataTransfer.setData('text/plain',id));
    title.addEventListener('input',()=>titleText.textContent=title.value||'Untitled requirement');
    status.addEventListener('change',()=>{board=status.value;drawBoards();status.focus();});
    wrap.read=()=>({id,title:title.value,description:description.value,status:status.value});
    wrap.move=v=>{status.value=v;};
    el('cards').append(wrap);return title;
  }
  function cards(){return [...el('cards').children];}
  function drawBoards(){
    for(const card of cards())card.hidden=card.read().status!==board;
    for(const id of ['boards','boards-bottom']){
      const nav=el(id);nav.replaceChildren(...Object.entries(statuses).map(([v,t])=>{
        const b=document.createElement('button');b.type='button';b.className='req-marker'+(v===board?' active':'');
        b.setAttribute('aria-current',String(v===board));b.append(t+' ');
        const count=document.createElement('small');count.textContent=cards().filter(c=>c.read().status===v).length;b.append(count);
        b.onclick=()=>{board=v;drawBoards();el(id).querySelector('[aria-current=true]').focus();};
        b.ondragover=e=>e.preventDefault();
        b.ondrop=e=>{e.preventDefault();const c=cards().find(c=>c.read().id===e.dataTransfer.getData('text/plain'));if(c){c.move(v);board=v;drawBoards();invalidate();}};
        return b;
      }));
    }
    summary();
  }
  function summary(){
    const scope=el('scope').value;
    el('summary-name').textContent=el('name').value.trim()||'Untitled package';
    el('summary-scope').textContent=scope==='bundle'?'Bundle':'Individual unit';
    el('summary-type').textContent=scope==='bundle'?el('children').children.length+' packages':el('kind').selectedOptions[0]?.textContent??'';
    el('summary-count').textContent=cards().map(n=>n.read()).filter(c=>c.title.trim()||c.description.trim()).length;
    el('summary-selected').textContent=selected.size;el('summary-deps').textContent=connections().size-selected.size;el('start-new').hidden=!revision;
  }
  function connections(){
    const related=new Set(selected);
    for(const id of related)for(const dep of catalog.find(p=>p.id===id)?.requires??[])related.add(dep);
    return related;
  }
  function drawCatalog(focus){
    const search=el('catalog-search').value.toLowerCase(), filter=el('catalog-kind').value, dep=connections(), open=new Set([...el('catalog').querySelectorAll('details[open]')].map(n=>n.dataset.kind));
    el('catalog').replaceChildren();let nextFocus;
    for(const kind of Object.keys(g.types)){
      const matches=catalog.filter(p=>p.kind===kind&&(!filter||p.kind===filter)&&[p.name,p.id].join(' ').toLowerCase().includes(search));
      if(!matches.length)continue;
      const group=document.createElement('details');group.className='source-group';group.dataset.kind=kind;group.open=!!search||!!filter||open.has(kind)||(!open.size&&kind==='module');
      const heading=document.createElement('summary');heading.textContent=kind[0].toUpperCase()+kind.slice(1)+'s · '+matches.filter(p=>dep.has(p.id)).length+' selected / '+matches.length;
      const grid=document.createElement('div');grid.className='source-grid';
      for(const p of matches){
        const label=document.createElement('label');label.className='source-card';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=dep.has(p.id);checkbox.disabled=checkbox.checked&&!selected.has(p.id);
        const title=document.createElement('b');title.textContent=p.name;const meta=document.createElement('small');meta.textContent=p.id+(p.requires.length?' · Requires: '+p.requires.join(', '):'');
        const text=document.createElement('span');text.append(title,meta);label.append(checkbox,text);grid.append(label);
        if(checkbox.disabled){const tag=document.createElement('small');tag.textContent='Required';label.append(tag);}
        checkbox.onchange=()=>{if(checkbox.checked)selected.add(p.id);else selected.delete(p.id);drawCatalog(p.id);invalidate();};
        if(focus===p.id)nextFocus=checkbox;
      }
      group.append(heading,grid);el('catalog').append(group);
    }
    const missing=[...dep].filter(id=>!catalog.some(p=>p.id===id));
    if(!el('catalog').children.length||missing.length){const p=document.createElement('p');p.className='muted';p.textContent=missing.length?'Required manifests not supplied: '+missing.join(', '):catalog.length?'No matching packages.':'Add manifests to choose connected packages.';el('catalog').append(p);}
    nextFocus?.focus();
  }
  kindOptions(el('catalog-kind'));el('catalog-kind').onchange=()=>drawCatalog();el('catalog-search').oninput=()=>drawCatalog();
  el('add-manifests').onclick=()=>el('manifest-input').click();
  el('manifest-input').onchange=async e=>{
    const incoming=[...e.target.files].slice(0,100);e.target.value='';let count=0;
    for(const file of incoming){
      if(file.size>262144)continue;
      try{
        const m=JSON.parse(await file.text());const valid=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_.-]{0,127}$/i.test(v);
        if(!valid(m?.id)||!Object.hasOwn(g.types,m.kind))continue;
        const requires=(Array.isArray(m.requires)?m.requires:[]).map(d=>typeof d==='string'?d:d?.id).filter(valid).slice(0,50);
        const p={id:m.id,name:typeof m.name==='string'?m.name.slice(0,100):m.id,kind:g.displayKind(m),requires:[...new Set(requires)]};
        const idx=catalog.findIndex(x=>x.id===p.id);if(idx>=0)catalog[idx]=p;else if(catalog.length<100)catalog.push(p);else continue;
        count++;
      }catch{ /* Ignore files that are not valid package manifests. */ }
    }
    drawCatalog();invalidate();msg(count+' package manifests added.',!count);
  };
  function snapshot(){
    return {catalog,selected:[...selected],sourceManifest:importedManifest,history,form:Object.fromEntries(fields.map(id=>[id,el(id).value])),cards:cards().map(n=>n.read()).filter(c=>c.title.trim()||c.description.trim()),children:[...el('children').children].map(n=>n.read())};
  }
  function generate(){
    try{
      const data=snapshot();
      const connected=[...connections()].map(id=>{const p=catalog.find(x=>x.id===id);return p?p.name+' ('+p.kind+': '+id+')'+(selected.has(id)?'':' [required]'):id+' [required, manifest not supplied]';});
      const notes=[connected.length?'Connected packages:\n'+connected.join('\n'):'',data.form.connections].filter(Boolean).join('\n\n');
      latest=g.files({...data.form,connections:notes,cards:data.cards,children:data.children,previousManifest:importedManifest,history,mode:el('development-mode').value==='existing'&&(exported||importedManifest)?'existing':'new'});
      return true;
    }catch(e){invalidate();if(!el('name').value.trim())showNameError(e.message);else msg(e.message,true);return false;}
  }
  window.addEventListener('message',event=>{
    if(event.source!==window.parent||event.data?.type!=='workspace:response')return;
    const run=pending.get(event.data.id);if(!run)return;
    pending.delete(event.data.id);clearTimeout(run.timer);
    const {status,result}=event.data;
    if(status>=200&&status<300&&!result?.error)run.resolve(result);else run.reject(Error(result?.error||'Workspace could not complete this request.'));
  });
  function request(method,body){
    return new Promise((resolve,reject)=>{
      if(window.parent===window){reject(Error('Open this module inside Workspace to save developments.'));return;}
      const id=++requestId;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Workspace did not respond. Your current development is still open.'));},12000);
      pending.set(id,{resolve,reject,timer});
      window.parent.postMessage({type:'workspace:request',id,method,body},'*');
    });
  }
  async function loadList(){
    const n=++listSequence, select=el('saved-developments'), previous=key??select.value;
    select.replaceChildren(option('','Loading developments…'));select.disabled=true;el('open-development').disabled=true;
    try{
      const result=await request('GET');if(n!==listSequence)return;
      if(!Array.isArray(result?.developments))throw Error('Workspace did not return saved developments.');
      select.replaceChildren(option('',result.developments.length?'Select a development…':'No saved developments'));
      for(const row of result.developments)select.append(option(row.key,row.name+' · '+(row.scope==='bundle'?'Bundle':row.kind)));
      if([...select.options].some(o=>o.value===previous))select.value=previous;
      select.disabled=false;el('open-development').disabled=busy||!select.value;
      el('mode').textContent=result.developments.length?'Choose a development saved in Workspace.':'Save a development in Develop new and it will appear here.';
    }catch(error){if(n===listSequence){select.replaceChildren(option('','Developments unavailable'));el('mode').textContent=error.message;}}
  }
  function setBusy(state){
    busy=state;for(const id of ['save-development','download','development-mode'])el(id).disabled=state;
    el('open-development').disabled=state||!el('saved-developments').value;
  }
  async function save(isExport=false){
    if(busy)return;
    if(!el('name').value.trim()){showNameError('Enter a display name before saving.');return;}
    const data=snapshot();
    if(isExport)data.history=[...data.history,{date:new Date().toISOString(),cards:data.cards}].slice(-5);
    const serialized=JSON.stringify(data);
    key??=newKey();
    if(!key){msg('Workspace could not create a development ID.',true);return;}
    setBusy(true);
    try{
      const result=await request('POST',{action:'save',key,revision,...data,exported:isExport});
      if(!Number.isSafeInteger(result?.revision))throw Error('The saved revision could not be confirmed.');
      revision=result.revision;exported=result.exported;history=data.history;baseline=serialized;el('start-new').hidden=false;
      msg(isExport?'Development saved and ZIP downloaded.':'Development saved.');
      if(el('development-mode').value==='existing')void loadList();
    }catch(error){msg((isExport?'ZIP downloaded, but saving failed: ':'')+error.message,true);}
    finally{setBusy(false);}
  }
  function applyDevelopment(d){
    clearNameError();
    catalog=d?.catalog??[];selected=new Set(d?.selected??[]);importedManifest=d?.sourceManifest??null;history=d?.history??[];key=d?.key??null;revision=d?.revision??0;exported=d?.exported===true;idEdited=!!d;board='requirements';
    for(const field of fields)el(field).value=d?.form?.[field]??({scope:'individual',kind:'module',version:'0.1.0'})[field]??'';
    el('scope').disabled=!!importedManifest;
    const single=!!importedManifest&&importedManifest.developmentScope!=='bundle';
    el('id').readOnly=single;
    el('kind').disabled=single;
    el('integrationId').readOnly=single&&!!importedManifest.integration_id;
    el('children').replaceChildren();d?.children?.forEach(child);el('cards').replaceChildren();d?.cards?.forEach(card);
    if(!el('cards').children.length)card();
    layout();drawBoards();drawCatalog();invalidate();baseline=JSON.stringify(snapshot());
  }
  function switchSafely(action){
    if(JSON.stringify(snapshot())===baseline){void action();return;}
    nextSwitch=action;el('switch-dialog').showModal();
  }
  el('cancel-switch').onclick=()=>el('switch-dialog').close();
  el('confirm-switch').onclick=()=>{const fn=nextSwitch;el('switch-dialog').close();void fn?.();};
  el('switch-dialog').addEventListener('close',()=>nextSwitch=null);
  el('save-development').onclick=()=>void save();
  el('saved-developments').onchange=()=>el('open-development').disabled=!el('saved-developments').value||busy;
  el('open-development').onclick=()=>{
    const chosen=el('saved-developments').value;if(!chosen||busy||chosen===key)return;
    switchSafely(async()=>{
      setBusy(true);
      try{const r=await request('POST',{action:'open',key:chosen});if(!r?.development)throw Error('Development not found.');applyDevelopment(r.development);msg('Development opened.');}
      catch(e){msg(e.message,true);}finally{setBusy(false);}
    });
  };
  kindOptions(el('kind'));card();drawBoards();
  el('name').addEventListener('input',()=>{if(!idEdited)el('id').value=slug(el('name').value);});
  el('id').addEventListener('input',()=>idEdited=!!el('id').value);
  el('scope').addEventListener('change',layout);el('kind').addEventListener('change',layout);
  for(const event of ['input','change'])el('module').addEventListener(event,e=>{if(!['upload','catalog-search','catalog-kind','manifest-input'].includes(e.target.id))invalidate();});
  el('add-card').onclick=()=>{const title=card({status:board});if(title){title.closest('details').open=true;title.focus();drawBoards();invalidate();}};
  el('add-child').onclick=()=>{child()?.focus();invalidate();};
  let activeFile='';
  for(const [file,description] of Object.entries(fileInfo)){
    const b=document.createElement('button');b.type='button';
    if(file==='manifest.json'||file==='meta/manifest.json'){b.dataset.briefLayout=file==='manifest.json'?'bundle':'individual';b.hidden=b.dataset.briefLayout!==el('scope').value;}
    const symbol=document.createElement('span');symbol.className='file-symbol';symbol.textContent=file.endsWith('manifest.json')?'{}':'≡';
    const name=document.createElement('span');const hint=document.createElement('small'); hint.textContent=description;name.append(file,hint);
    const arrow=document.createElement('span');arrow.textContent='›';arrow.setAttribute('aria-hidden','true');
    b.append(symbol,name,arrow);
    b.onclick=()=>{if(!generate())return;activeFile=file;el('preview-title').textContent=file;el('preview').textContent=latest[file]??'This file is not part of this export.';el('copy').disabled=!Object.hasOwn(latest,file);el('preview-dialog').showModal();};
    el('file-list').append(b);
  }
  el('download').onclick=()=>{
    if(!generate())return;
    try{const url=URL.createObjectURL(g.zip(latest));const a=document.createElement('a');a.href=url;a.download=(slug(el('name').value)||'workspace')+'-development.zip';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);msg('Development ZIP downloaded.');if(window.parent!==window)void save(true);}
    catch(e){msg(e.message,true);}
  };
  el('copy').onclick=async()=>{
    if(!latest||!Object.hasOwn(latest,activeFile))return;
    try{await navigator.clipboard.writeText(latest[activeFile]);el('copy').textContent='Copied';}
    catch{el('preview').focus();const range=document.createRange();range.selectNodeContents(el('preview'));const s=window.getSelection();s.removeAllRanges();s.addRange(range);el('copy').textContent='Selected · Ctrl+C / ⌘C';}
  };
  el('close-preview').onclick=()=>el('preview-dialog').close();
  el('preview-dialog').addEventListener('close',()=>el('copy').textContent='Copy content');
  el('development-mode').onchange=()=>{
    const existing=el('development-mode').value==='existing';
    if(existing){el('existing').hidden=false;void loadList();return;}
    el('existing').hidden=true;++listSequence;
    if(key&&revision>0){
      el('development-mode').value='existing';el('existing').hidden=false;
      switchSafely(()=>{el('development-mode').value='new';el('existing').hidden=true;applyDevelopment();msg('New development.');});
    }
  };
  el('start-new').onclick=()=>switchSafely(()=>{el('development-mode').value='new';el('existing').hidden=true;applyDevelopment();msg('New development.');});
  el('import').onclick=()=>el('upload').click();
  el('upload').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{
      const brief=await g.importBrief(file), m=brief.previousManifest;
      switchSafely(()=>{
        applyDevelopment({exported:true,sourceManifest:m,form:{...m,scope:brief.children?'bundle':'individual',kind:g.displayKind(m)??'module',integrationId:m.integration_id??'',connections:brief.connections},children:brief.children,cards:brief.cards});
        importedManifest=m;history=brief.history.slice(-5);el('development-mode').value='existing';el('existing').hidden=false;void loadList();msg('ZIP opened. Save it to add it to your developments.');
      });
    }catch(error){msg(error.message,true);}
  };
  layout();drawCatalog();baseline=JSON.stringify(snapshot());
})();
