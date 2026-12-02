/* PropTech Sprints: shared, RLS-protected sprint catalog + per-task sprint assignment */
(function(){
'use strict';
const byId=id=>document.getElementById(id);
const escapeText=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let sprints=[],selected='',loaded=false,refreshing=false;
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value);
const editable=()=>['admin','editor'].includes(window.ProptechSession?.role||'');
const slug=item=>item?.id||'';
const allowedType=item=>item&&['activity','subtask'].includes(item.type);
function currentSprint(){return sprints.find(s=>s.id===selected)||null}
function listTasks(){return data.filter(allowedType)}
function sprintTaskIds(id){return listTasks().filter(x=>x.sprintId===id)}
function labelDate(str){return str||'No date'}
function renderSprintView(){
 const root=byId('sprintsContent');if(!root)return;
 if(!window.ProptechSession){
  root.innerHTML='<p class="muted">Sign in to load shared sprints.</p>';return;
 }
 if(!sprints.length){
  root.innerHTML='<div class="sp-empty"><h3>No sprints created yet</h3><p>Create a sprint to plan a time-boxed set of Tasks or Subtasks. Weekly Priorities are separate.</p>'+(editable()?'<button class="btn primary" type="button" id="spCreate">+ New sprint</button>':'')+'</div>';
  byId('spCreate')?.addEventListener('click',createSprint);return;
 }
 if(!selected||!sprints.some(x=>x.id===selected))selected=sprints[0].id;
 const sprint=currentSprint(),tasks=sprintTaskIds(selected),done=tasks.filter(x=>x.status==='Done').length;
 const unassigned=listTasks().filter(x=>x.sprintId!==selected);
 const ordered=[...tasks].sort((a,b)=>a.status.localeCompare(b.status)||a.title.localeCompare(b.title));
 root.innerHTML='<div class="sp-toolbar"><label class="sp-field">Sprint<select id="spSelect">'+sprints.map(x=>'<option value="'+escapeText(x.id)+'" '+(x.id===selected?'selected':'')+'>'+escapeText(x.name)+'</option>').join('')+'</select></label>'+
 (editable()?'<button type="button" class="btn" id="spCreate">+ New sprint</button><button type="button" class="btn" id="spEdit">Edit sprint</button>':'')+'<button type="button" class="btn" id="spRefresh">Refresh</button></div>'+
 '<div class="sp-summary"><div class="sp-summary-info"><h3>'+escapeText(sprint.name)+'</h3><p>'+escapeText(sprint.goal||'No sprint goal set')+'</p><p><strong>'+escapeText(sprint.status)+'</strong> · '+escapeText(labelDate(sprint.start_date))+' – '+escapeText(labelDate(sprint.end_date))+'</p></div><div class="sp-progress"><strong>'+done+' / '+tasks.length+'</strong><span>Tasks & subtasks Done</span><div class="sp-progress-rail"><i style="width:'+(tasks.length?Math.round(done/tasks.length*100):0)+'%"></i></div></div></div>'+
 (editable()?'<div class="sp-assign"><label for="spTaskPick">Put a task in this sprint</label><select id="spTaskPick"><option value="">Choose Task / Subtask…</option>'+unassigned.map(x=>'<option value="'+escapeText(x.id)+'">'+escapeText(x.title)+' · '+escapeText(x.owner||'Unassigned')+'</option>').join('')+'</select><button type="button" class="btn primary" id="spAssign">Add to sprint</button></div>':'')+
 '<h4>Sprint work ('+tasks.length+')</h4><div class="sp-items">'+(tasks.length?ordered.map(x=>'<div class="sp-task"><div class="sp-task-main"><button class="sp-task-title" type="button" data-sp-open="'+escapeText(x.id)+'">'+escapeText(window.PropPrivacy?.safeTitle(x.title)||x.title)+'</button><small>'+escapeText(x.owner||'Unassigned')+' · '+escapeText(x.type==='subtask'?'Subtask':'Task')+'</small></div><span class="sp-status">'+escapeText(x.status)+'</span>'+(editable()?'<button class="sp-remove" type="button" data-sp-remove="'+escapeText(x.id)+'" title="Remove from sprint">Remove</button>':'')+'</div>').join(''):'<p class="muted">No tasks assigned to this sprint yet.</p>')+'</div>'+
 '<p class="sp-note">A Task may be assigned to one sprint at a time. Sprint membership does not automatically change weekly priorities.</p>';
 byId('spSelect').onchange=e=>{selected=e.target.value;renderSprintView()};
 byId('spCreate')?.addEventListener('click',createSprint);
 byId('spEdit')?.addEventListener('click',editSprint);
 byId('spRefresh')?.addEventListener('click',()=>refreshSprints(true));
 byId('spAssign')?.addEventListener('click',()=>assignTask(byId('spTaskPick').value,selected));
 root.querySelectorAll('[data-sp-open]').forEach(btn=>btn.onclick=()=>edit(btn.dataset.spOpen));
 root.querySelectorAll('[data-sp-remove]').forEach(btn=>btn.onclick=()=>assignTask(btn.dataset.spRemove,''));
}
function updateEditSelect(item){
 const control=byId('spEditSelect');if(!control)return;
 control.innerHTML='<option value="">Backlog (no sprint)</option>'+sprints.map(x=>'<option value="'+escapeText(x.id)+'">'+escapeText(x.name)+'</option>').join('');
 control.value=item?.sprintId||'';
 control.disabled=!editable();
}
function renderSprints(){
 renderSprintView();
 if(byId('editor')?.open){const item=data.find(x=>x.id===byId('editId')?.value);updateEditSelect(item)}
}
async function refreshSprints(showError=false){
 const client=window.ProptechClient;if(!client||!window.ProptechSession||refreshing)return;
 refreshing=true;
 try{
  const {data:rows,error}=await client.from('proptech_sprints').select('*').order('start_date',{ascending:false});
  if(error)throw error;
  sprints=rows||[];loaded=true;renderSprints();
 }catch(error){if(showError)alert('Could not load sprints: '+error.message);else console.warn('Sprints unavailable:',error.message)}
 finally{refreshing=false}
}
function validInput(name,start,end){
 if(!name||name.trim().length>120)return 'Enter a sprint name (up to 120 characters).';
 if(!validDate(start)||!validDate(end)||end<start)return 'End date must be on or after start date.';
 return null;
}
async function createSprint(){
 if(!editable())return;
 const name=prompt('Sprint name (e.g. Sprint 1 · December 2026)');if(name===null)return;
 const start=prompt('Sprint starts (YYYY-MM-DD)',new Date().toISOString().slice(0,10));if(start===null)return;
 const end=prompt('Sprint ends (YYYY-MM-DD)',start);if(end===null)return;
 const message=validInput(name,start,end);if(message){alert(message);return}
 const goal=prompt('Sprint goal (optional)','');if(goal===null)return;
 const {data:row,error}=await window.ProptechClient.from('proptech_sprints').insert({name:name.trim(),start_date:start,end_date:end,goal:goal.slice(0,1000),status:'Planned'}).select('*').single();
 if(error){alert('Cannot create sprint: '+error.message);return}
 selected=row.id;await refreshSprints(true);
}
async function editSprint(){
 if(!editable())return;
 const sprint=currentSprint();if(!sprint)return;
 const name=prompt('Sprint name',sprint.name);if(name===null)return;
 const start=prompt('Start date (YYYY-MM-DD)',sprint.start_date);if(start===null)return;
 const end=prompt('End date (YYYY-MM-DD)',sprint.end_date);if(end===null)return;
 const message=validInput(name,start,end);if(message){alert(message);return}
 const goal=prompt('Sprint goal',sprint.goal);if(goal===null)return;
 const status=prompt('Status: Planned, Active or Completed',sprint.status);if(status===null)return;
 if(!['Planned','Active','Completed'].includes(status)){alert('Choose a valid sprint status.');return}
 const {data:rows,error}=await window.ProptechClient.from('proptech_sprints')
  .update({name:name.trim(),start_date:start,end_date:end,goal:goal.slice(0,1000),status,updated_at:new Date().toISOString()})
  .eq('id',sprint.id).eq('updated_at',sprint.updated_at).select('*');
 if(error){alert('Sprint update failed: '+error.message);return}
 if(!rows?.length){alert('Another team member edited this sprint. Refresh and retry.');await refreshSprints(true);return}
 await refreshSprints(true);
}
function assignTask(id,sprintId){
 if(!editable()||!id)return;
 const item=data.find(x=>x.id===id);
 if(!allowedType(item))return;
 if(sprintId&&!sprints.some(x=>x.id===sprintId))return alert('Sprint not found. Refresh.');
 if(item.sprintId&&item.sprintId!==sprintId){
  if(!confirm('This task is already in a sprint. Move it to the selected sprint?'))return;
 }
 item.sprintId=sprintId||'';
 store();render();
}
const nav=document.querySelector('[data-view="sprints"]');
const entry=byId('sprints');
if(!entry){console.warn('Missing Sprints section');return}
const panel=entry.querySelector('.panel')||entry;
panel.innerHTML='<div class="panelHead"><div><h2>Sprints</h2><p class="muted">Create sprint timeboxes, plan tasks and track completion. Weekly Priorities remain independent.</p></div></div><div id="sprintsContent"></div>';
const form=byId('editform');
const editorSection=document.createElement('div');editorSection.className='field';
editorSection.innerHTML='<label for="spEditSelect">Sprint</label><select id="spEditSelect"></select><small class="caption">Optional. Can be changed in the Sprints page too.</small>';
form.querySelector('#rankField')?.before(editorSection);
const priorEdit=edit;
edit=function(id,...args){priorEdit(id,...args);updateEditSelect(id?data.find(x=>x.id===id):null)};
const priorSubmit=form.onsubmit;
form.onsubmit=function(event){
 const id=byId('editId').value;
 const choice=byId('spEditSelect').value;
 const old=!!data.find(x=>x.id===id);
 const r=priorSubmit.call(this,event);
 if(!byId('editor').open&&editable()){
  const x=old?data.find(x=>x.id===id):data.at(-1);
  if(allowedType(x)&&x.sprintId!==choice){x.sprintId=choice;store();render()}
 }
 return r;
};
const priorRender=render;
render=function(){priorRender();renderSprints()};
window.addEventListener('proptech:session',()=>refreshSprints(true));
window.addEventListener('proptech:signout',()=>{sprints=[];loaded=false;renderSprintView()});
window.addEventListener('proptech:workspaceLoaded',renderSprints);
if(window.ProptechSession)refreshSprints();
else renderSprints();
})();