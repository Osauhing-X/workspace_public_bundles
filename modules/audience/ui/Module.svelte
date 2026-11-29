<script>
  import { onMount } from 'svelte';
  import { moduleRequest } from './bridge.js';
  import AudienceBoard from '../legacy/routes/audience-board.svelte';
  const i18n = { title: 'Resend contacts', subscribers: 'Subscribers', description: 'Manage contacts in the selected Resend account. Subscription changes apply only to Resend.', landingVisibility: 'Website subscription form' };
  let groups=$state([]),allContacts=$state([]),setup=$state([]),source=$state('all'),search=$state('');
  let people=$state([]), directoryAvailable=$state(false), draft=$state(null);
  let pageIndex=$state(0), selectedEmail=$state('');
  $effect(()=>{source;search;pageIndex=0;});
  const selected=$derived(groups.find(group=>group.id===source));
  const rows=$derived((source==='people'?people:source==='all'?allContacts:selected?.contacts??[]).filter(contact=>`${contact.email} ${contact.name??''}`.toLowerCase().includes(search.toLowerCase())));
  const pageRows=$derived(rows.slice(pageIndex*50,(pageIndex+1)*50));
  const person=$derived(pageRows.find(contact=>contact.email===selectedEmail)??pageRows[0]);
  const displayName=contact=>contact.name?.trim()||contact.email;
  const initials=contact=>displayName(contact).split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
  let contacts = $state([]), publicEnabled = $state(false), loaded = $state(false);
  let loading = $state(false), saving = $state(false), error = $state(null), message = $state(null);
  async function load() {
    loading = true; error = null;
    try {
      const response = await moduleRequest('module'); const result = await response.json();
      if (typeof result.public_enabled === 'boolean') publicEnabled = result.public_enabled;
      if (!response.ok || result.error) throw new Error(result.error || 'Could not load contacts.');
      directoryAvailable=Array.isArray(result.people);people=result.people??[];
      contacts = result.contacts ?? []; loaded = true;
      groups=result.groups??[{id:'resend',label:'Resend',status:'ready',contacts}];allContacts=result.all_contacts??contacts.map(contact=>({...contact,sources:['resend']}));setup=result.setup??[];
      pageIndex=0;
      if(source!=='all'&&source!=='people'&&!groups.some(group=>group.id===source))source='all';
    } catch (reason) { error = reason.message; }
    finally { loading = false; }
  }
  onMount(load);
  const contactName = contact => [contact.first_name ?? contact.firstName, contact.last_name ?? contact.lastName].filter(Boolean).join(' ');
  async function savePerson(event){
    if(!event.currentTarget.form?.reportValidity())return;
    const pending={...draft};
    if(await operation({...pending,action:'person-save'},'Person saved.')){
      source='people';selectedEmail=pending.email.trim().toLowerCase();draft=null;
    }
  }
  async function operation(payload, success) {
    saving = true; error = null; message = null;
    try {
      const response = await moduleRequest('module', { method: 'POST', body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || 'Audience operation failed.');
      message = result.existed ? 'Contact already exists. Its subscription was not changed.' : success;
      await load(); return true;
    } catch (reason) { error = reason.message; return false; }
    finally { saving = false; }
  }
</script>
<main>
<section class="communication"><header><div><small>PEOPLE DIRECTORY</small><h1>Human Resources</h1><p>One contact overview, with each source kept separate. A customer or Auth account is not proof of marketing consent.</p></div><button disabled={loading||saving} onclick={load}>{loading?'Loading…':'Refresh contacts'}</button></header><nav aria-label="Contact sources">{#if directoryAvailable}<button class:active={source==='people'} onclick={()=>source='people'}>People <span>{people.length}</span></button>{/if}<button class:active={source==='all'} onclick={()=>source='all'}>All <span>{allContacts.length}</span></button>{#each groups as group}<button class:active={source===group.id} onclick={()=>source=group.id}>{group.label} <span>{group.status==='ready'?group.contacts.length:'Unavailable'}</span></button>{/each}</nav>{#if error}<p role="alert">{error}</p>{/if}{#each setup as note}<p class="hint">{note} Choose connections in Module information → Service connections.</p>{/each}{#each groups.filter(group=>group.status==='unavailable') as group}<p class="warning" role="status">{group.error}</p>{/each}{#if loaded&&!groups.length}<p>No configured contact source is available. Select an installed connection in Service connections below.</p>{/if}
{#if directoryAvailable}
 <button onclick={()=>{source='people';draft={name:'',email:'',role:'',team:''};}}>Add person</button>
 {#if draft}
  <form class="person-editor">
   <label>Name<input required maxlength="160" bind:value={draft.name}></label>
   <label>Email<input type="email" required maxlength="254" bind:value={draft.email}></label>
   <label>Role<input maxlength="100" bind:value={draft.role}></label>
   <label>Team<input maxlength="100" bind:value={draft.team}></label>
   <button type="button" onclick={savePerson} disabled={saving}>Save person</button>
   <button type="button" onclick={()=>draft=null}>Cancel</button>
  </form>
 {/if}
 {#if source==='people'&&message}<p role="status">{message}</p>{/if}
{/if}
{#if source!=='resend'}<label class="search">Find a contact<input type="search" bind:value={search} placeholder="Email or name"></label><div class="people-directory">
  <aside aria-label="People">
    {#each pageRows as contact (contact.email)}
      <button class:active={person?.email===contact.email} aria-pressed={person?.email===contact.email} onclick={()=>selectedEmail=contact.email}>
        <span class="person-avatar" aria-hidden="true">{initials(contact)}</span>
        <span><strong>{displayName(contact)}</strong><small>{contact.email}</small></span>
      </button>
    {:else}
      <p>{loading?'Loading contacts…':selected?.status==='unavailable'?'This source is unavailable.':'No contacts in this view.'}</p>
    {/each}
  </aside>
  {#if person}
    <article class="person-card">
      <h2>{displayName(person)}</h2>
      <dl>
        <dt>Email</dt><dd><a href={'mailto:'+encodeURIComponent(person.email)}>{person.email}</a></dd>
        {#if source==='people'}<dt>Role</dt><dd>{person.role||'—'}</dd><dt>Team</dt><dd>{person.team||'—'}</dd>{:else}<dt>Sources</dt><dd>{(person.sources??[source]).map(id=>groups.find(group=>group.id===id)?.label??id).join(', ')}</dd>
        <dt>Email consent</dt><dd>{person.unsubscribed===true?'Opted out':'Not inferred'}</dd>{/if}
      </dl>
      {#if source==='people'}<button onclick={()=>draft={...person}}>Edit person</button>{/if}
    </article>
  {/if}
</div><div class="contact-paging"><span>{rows.length} contacts · page {pageIndex+1} of {Math.max(1,Math.ceil(rows.length/50))}</span><button disabled={pageIndex===0} onclick={()=>pageIndex--}>Previous</button><button disabled={(pageIndex+1)*50>=rows.length} onclick={()=>pageIndex++}>Next</button></div>{/if}</section>
{#if source==='resend'&&selected?.status==='ready'}
<AudienceBoard {i18n} {contacts} {loaded} {loading} {saving} {error} {message} {publicEnabled} {contactName} onRefresh={load}
  onAddContact={payload => operation({ ...payload, action: 'add' }, 'Contact created in Resend.')}
  onUpdateContact={payload => operation({ ...payload, action: 'update' }, 'Contact updated in Resend.')}
  onRemoveContact={id => operation({ action: 'remove', id }, 'Contact removed from Resend.')}
  onSavePublicSetting={public_enabled => operation({ action: 'settings', public_enabled }, 'Website visibility saved.')} />
{/if}
</main>
<style>.contact-paging{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:12px;font-size:12px}.contact-paging span{margin-right:auto}main{padding:16px;width:min(100%,1280px);box-sizing:border-box;margin-inline:auto}.communication{padding:24px;background:#fff;border:1px solid #dce2e7;border-radius:12px;font:14px/1.6 system-ui;color:#344054}.communication header{display:flex;align-items:start;justify-content:space-between;gap:20px}.communication h1{font-size:28px;letter-spacing:-.03em;margin:6px 0;color:#101828}.communication small{font:10px ui-monospace,monospace;letter-spacing:.14em;color:#667085}.communication p{max-width:760px}.communication nav{display:flex;flex-wrap:wrap;gap:8px;margin:20px 0}.communication button{min-height:42px;border:1px solid #d0d5dd;border-radius:7px;background:#fff;padding:9px 14px;font:inherit;color:#344054;cursor:pointer}.communication button.active{background:#172033;color:#fff;border-color:#172033}.communication nav span{font-size:12px;margin-left:8px}.search{display:grid;gap:6px;max-width:360px;margin:16px 0}.search input{padding:11px;border:1px solid #d0d5dd;border-radius:7px;font:inherit}.hint,.warning{padding:12px;border:1px solid #ead8a5;background:#fffbf1;border-radius:7px}.communication :is(button,input):focus-visible{outline:3px solid #947000;outline-offset:3px}@media(max-width:600px){main{padding:10px}.communication{padding:16px}.communication header{flex-direction:column}.communication h1{font-size:24px}}
.people-directory{display:grid;grid-template-columns:minmax(200px,280px) minmax(0,1fr);border:1px solid var(--override-border,#dce2e7);border-radius:10px;overflow:hidden}
.people-directory aside{background:var(--override-box,#f8fafc);padding:10px;max-height:420px;overflow:auto}
.people-directory aside button{display:flex;gap:10px;align-items:center;width:100%;text-align:left;margin-block:4px;overflow-wrap:anywhere}
.people-directory aside button small{display:block;letter-spacing:normal;color:inherit}
.person-avatar{display:grid;place-items:center;flex:0 0 32px;height:32px;border-radius:8px;background:#f7e7af;color:#4d3c17}
.person-card{padding:20px 28px;min-width:0}
.person-card h2{margin:0 0 18px}
.person-card dl{display:grid;grid-template-columns:max-content 1fr;gap:12px 20px}
.person-card dt{font-weight:600}
.person-card dd{margin:0;overflow-wrap:anywhere}
@media(max-width:620px){.people-directory{grid-template-columns:1fr}.people-directory aside{max-height:240px}.person-card{padding:16px}}
 .person-editor{display:grid;gap:.75rem;grid-template-columns:repeat(2,minmax(0,1fr));margin-block:1rem;max-width:40rem}.person-editor label{display:grid;gap:.25rem}.person-editor input{width:100%;min-width:0}.person-editor button{justify-self:start}</style>
