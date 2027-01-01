(function(root){
  'use strict';
  const types = Object.freeze({module:'modules',integration:'integrations',service:'services',application:'applications',addon:'addon'});
  const statuses = ['requirements','progress','done'];
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  const max = 4*1024*1024;
  const safe = /^(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/;
  function clean(s, length=1000){return String(s??'').trim().slice(0,length);}
  function displayKind(m){
    return m.kind==='integration'&&(m.service===true||(m.runtime?.type==='node'&&m.runtime.background===true))?'service':m.kind;
  }
  function manifest(input,index=0){
    const id=String(input.id??'').trim(), kind=displayKind(input), name=clean(input.name,100);
    const version=clean(input.version,64);
    if(!name||id.length<2||id.length>63||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))throw Error('Use a name and a valid package ID (2-63 lowercase letters, numbers and hyphens).');
    if(!Object.hasOwn(types,kind))throw Error('Choose a Workspace package type.');
    if(!/^\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/i.test(version))throw Error('Use a version such as 0.1.0.');
    const d={schema_version:1,id,kind,version,name,description:clean(input.description,400),environment:[],actions:[],cron:[],runtime:{type:'none'}};
    if(!d.description)delete d.description;
    if(kind==='application')d.runtime={type:'static',document_root:'public',port:4173+index};
    if(kind==='service'){d.kind='integration';d.service=true;}
    if(d.kind==='integration')d.integration_id=String(input.integrationId??input.integration_id??'').trim();
    if(d.kind==='integration'&&(d.integration_id.length>128||!/^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)+$/.test(d.integration_id)))throw Error('Enter an integration ID such as ee.company.inventory.');
    return d;
  }
  function files(input, now=new Date()){
    const existing=input.mode==='existing', bundle=input.scope==='bundle';
    const children=bundle?input.children??[]:[input];
    if(!children.length||children.length>24)throw Error('A bundle needs 1–24 child packages.');
    const old=input.previousManifest;
    if(old&&bundle!==(old.developmentScope==='bundle'))throw Error('An imported development must keep its scope.');
    if(bundle&&old&&(!Array.isArray(old.packages)||!old.packages.length||old.packages.some(row=>!row?.original||row.original.id!==row.id||displayKind(row.original)!==row.kind)))
      throw Error('Missing original package settings. Re-import the original ZIP before exporting.');
    const manifests=children.map((child,index)=>{
      const next=manifest(child,index);
      const originId=child.originId??next.id;
      const original=bundle?old?.packages?.find(row=>row.id===originId)?.original:old;
      if(bundle&&child.originId&&(!original||originId!==next.id))throw Error('An existing package must keep its ID and type.');
      if(bundle&&child.originId===''&&old?.packages?.some(row=>row.id===next.id))throw Error('This ID belongs to an imported package. Choose a new ID.');
      if(!original)return next;
      if(displayKind(original)!==displayKind(next)||original.id!==next.id)throw Error('An existing package must keep its ID and type.');
      if(original.integration_id&&original.integration_id!==next.integration_id)throw Error('An existing package must keep its integration ID.');
      // The child form edits identity labels and version only. Keep the
      // remaining declarations attached to this exact package, never its position.
      const merged={...original,...next,schema_version:original.schema_version??next.schema_version};
      for(const field of ['environment','actions','cron','runtime']){
        if(original[field]!==undefined)merged[field]=original[field];
      }
      if(next.kind==='application'&&original.runtime?.type==='none')merged.runtime=next.runtime;
      if(!bundle&&!next.description)delete merged.description;
      return merged;
    });
    if(new Set(manifests.map(m=>m.id)).size!==manifests.length)throw Error('Use a different package ID for each package.');
    const cards=(input.cards??[]).slice(0,100).map((c,i)=>({id:clean(c.id,80)||'item-'+(i+1),status:statuses.includes(c.status)?c.status:'requirements',title:clean(c.title,200),description:clean(c.description,3000)})).filter(c=>c.title);
    if(!cards.length)throw Error('Add at least one requirement.');
    const deps=clean(input.connections,10000)||'No selected connections. Do not invent endpoints.';
    const manifestDocument=bundle?{developmentScope:'bundle',name:clean(input.name,100),packages:manifests.map(m=>({id:m.id,kind:displayKind(m),path:types[displayKind(m)]+'/'+m.id+'/meta/manifest.json'}))}:manifests[0];
    if(bundle&&!manifestDocument.name)throw Error('Enter a bundle name.');
    const history=Array.isArray(input.history)?input.history.slice(-19):[];
    const o=Object.create(null);
    const out=(p,v)=>{o[p]=typeof v==='string'?v:JSON.stringify(v,null,2)+'\n';};
    out(bundle?'manifest.json':'meta/manifest.json',manifestDocument);
    if(bundle) for(const m of manifests)out(types[displayKind(m)]+'/'+m.id+'/meta/manifest.json',m);
    out('development_requirements.txt','DEVELOPMENT REQUIREMENTS\n\n'+statuses.map(s=>'['+s.toUpperCase()+']\n'+cards.filter(c=>c.status===s).map(c=>'- '+c.title+'\n  '+c.description).join('\n')).join('\n\n')+'\n\n--- WORKSPACE HISTORY JSON ---\n'+JSON.stringify([...history,{date:now.toISOString(),cards}],null,2)+'\n');
    out('promp_and_api_endpoints.txt',(existing?'UPDATE AN EXISTING WORKSPACE PACKAGE. Preserve existing source, identity and unrelated behavior.':'CREATE WORKSPACE PACKAGE SOURCE. The attached files are a development brief, not an installed package.')+'\nRead development_requirements.txt as individual Kanban cards. Implement outstanding requirements; keep already completed behavior. Verify current Core APIs, permission model and manifest schema against official Workspace sources. Do not change Core UI or hard-code access tokens. Use only approved package dependencies and never treat these notes as access grants. Add tests.\n\nAPI CONTRACT NOTES (verify before use)\n'+deps+'\n');
    out('source_types_code_structure.txt','Workspace package types\n\n'+Object.entries(types).map(([type,path])=>type+': '+path+'/<package-id>/meta/manifest.json').join('\n')+'\n\nKeep code, optional ui/, and documentation inside each package. Use the supported Core sandbox and declared APIs. Use kind integration with service: true for Services. For new static Applications create public/index.html and review the placeholder runtime.port before installation. Preserve existing runtime settings. Folder membership grants no API or data access. Published JSON requires both approvals for the exact caller, target, verb and logical path, for example GET /data/folder?id=calendar&path=/users. Never assume a general RPC endpoint exists.\n');
    out('bundle_folder_structure.txt',(bundle?'Development bundle (root manifest is a brief, not an installable Core manifest):\n  manifest.json\n'+manifestDocument.packages.map(p=>'  '+p.path).join('\n'):'Individual package ['+displayKind(manifests[0])+']: meta/manifest.json belongs under the package root metadata directory.')+'\n');
    return o;
  }
  function crc(bytes){let c=-1;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^(-(c&1)&0xedb88320);}return(c^-1)>>>0;}
  function zip(entries){
    let offset=0, total=0;const local=[],central=[];
    for(const [path,value] of Object.entries(entries)){
      if(!safe.test(path))throw Error('Unsafe archive path.');
      const name=encoder.encode(path), bytes=encoder.encode(value), hash=crc(bytes);
      total+=bytes.length;if(total>max)throw Error('Development ZIP exceeds 4 MB.');
      const h=new Uint8Array(30+name.length), a=new DataView(h.buffer);
      a.setUint32(0,0x04034b50,true); a.setUint16(4,20,true);a.setUint16(6,2048,true);a.setUint32(14,hash,true);a.setUint32(18,bytes.length,true);a.setUint32(22,bytes.length,true);a.setUint16(26,name.length,true);h.set(name,30);
      const c=new Uint8Array(46+name.length), b=new DataView(c.buffer);
      b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);b.setUint16(6,20,true);b.setUint16(8,2048,true);b.setUint32(16,hash,true);b.setUint32(20,bytes.length,true);b.setUint32(24,bytes.length,true);b.setUint16(28,name.length,true);b.setUint32(42,offset,true);c.set(name,46);
      local.push(h,bytes);central.push(c);offset+=h.length+bytes.length;
    }
    const e=new Uint8Array(22), v=new DataView(e.buffer);
    v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length,true);v.setUint16(10,central.length,true);v.setUint32(12,central.reduce((n,b)=>n+b.length,0),true);v.setUint32(16,offset,true);
    return new Blob([...local,...central,e],{type:'application/zip'});
  }
  async function importBrief(blob){
    if(blob.size>max+65536||blob.size<22)throw Error('Choose a development ZIP no larger than 4 MB.');
    const bytes=new Uint8Array(await blob.arrayBuffer()), v=new DataView(bytes.buffer);
    const end=bytes.length-22;if(v.getUint32(end,true)!==0x06054b50)throw Error('Import a ZIP previously exported by AI Prompt.');
    const count=v.getUint16(end+10,true), start=v.getUint32(end+16,true);
    if(count>60||start>=end||start+v.getUint32(end+12,true)!==end)throw Error('Invalid ZIP directory.');
    let p=start,total=0;const result=Object.create(null);
    for(let i=0;i<count;i++){
      if(p+46>end||v.getUint32(p,true)!==0x02014b50||v.getUint16(p+10,true)!==0||v.getUint16(p+8,true)!==2048)throw Error('Import a ZIP previously exported by AI Prompt.');
      const size=v.getUint32(p+24,true), n=v.getUint16(p+28,true), off=v.getUint32(p+42,true);
      if(p+46+n>end||off+30>start||v.getUint32(off,true)!==0x04034b50)throw Error('Invalid ZIP entry.');
      const path=decoder.decode(bytes.subarray(p+46,p+46+n));
      const dataAt=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true);
      total+=size;
      if(!safe.test(path)||Object.hasOwn(result,path)||dataAt+size>start||total>max)throw Error('Invalid or oversized ZIP entry.');
      const data=bytes.subarray(dataAt,dataAt+size);
      if(crc(data)!==v.getUint32(p+16,true))throw Error('ZIP entry integrity check failed.');
      result[path]=decoder.decode(data);p+=46+n+v.getUint16(p+30,true)+v.getUint16(p+32,true);
    }
    if(p!==end||(!result['manifest.json']&&!result['meta/manifest.json'])||!result['development_requirements.txt'])throw Error('Development manifest or requirements missing.');
    const marker='\n--- WORKSPACE HISTORY JSON ---\n';
    const req=result['development_requirements.txt'].split(marker);
    if(req.length!==2)throw Error('Requirements history is missing or invalid.');
    const history=JSON.parse(req[1]);if(!Array.isArray(history))throw Error('Invalid requirements history.');
    if(result['manifest.json']&&result['meta/manifest.json'])throw Error('Conflicting development manifests.');
    const previousManifest=JSON.parse(result['meta/manifest.json']??result['manifest.json']);
    let children;
    if(previousManifest.developmentScope==='bundle'){
      const rows=previousManifest.packages;
      if(!Array.isArray(rows)||!rows.length||rows.length>24||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error('Invalid bundle package list.');
      children=rows.map(row=>{
        const legacy=types[row.kind]+'/'+row.id+'/manifest.json', canonical=types[row.kind]+'/'+row.id+'/meta/manifest.json';
        if(!Object.hasOwn(types,row.kind)||![legacy,canonical].includes(row.path)||!Object.hasOwn(result,row.path)||(Object.hasOwn(result,legacy)&&Object.hasOwn(result,canonical)))throw Error('Invalid or conflicting bundle package path.');
        const original=JSON.parse(result[row.path]);
        if(original.id!==row.id||displayKind(original)!==row.kind)throw Error('Bundle package identity mismatch.');
        row.original=original;
        return {...original,originId:row.id};
      });
    }
    return {previousManifest,children,history,cards:history.at(-1)?.cards??[],connections:(result['promp_and_api_endpoints.txt']??'').split('API CONTRACT NOTES (verify before use)\n')[1]?.trim()??''};
  }
  root.AIPrompt=Object.freeze({files,zip,importBrief,manifest,types,displayKind});
})(globalThis);
