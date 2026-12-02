/* User Management v10: all admin mutations run through a protected Edge Function. */
(function(){
"use strict";
const settings=document.getElementById("settings")?.querySelector(".panel");
if(!settings)return;
const section=document.createElement("section");
section.id="ptUserManagement";
section.className="p8-settings";
section.hidden=true;
const directory=settings.querySelector("#p8Directory");
if(directory)settings.insertBefore(section,directory);else settings.appendChild(section);
const style=document.createElement("style");
style.textContent=[
"#ptUserManagement{margin-top:24px;padding-top:20px;border-top:1px solid #e4d7cf}",
"#ptUserManagement[hidden]{display:none}",
"#ptUserManagement .um-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}",
"#ptUserManagement .um-head h3{margin:0 0 5px}",
"#ptUserManagement .um-head p{margin:0;color:#7a685d;font-size:12px;max-width:680px}",
"#ptUserManagement .um-invite{display:grid;grid-template-columns:minmax(200px,2fr) minmax(110px,1fr) auto;gap:10px;align-items:end;padding:15px;background:#fff9f4;border:1px solid #e6d9cd;border-radius:12px;margin:16px 0}",
"#ptUserManagement .um-invite label{display:grid;gap:5px;font-weight:650;font-size:12px}",
"#ptUserManagement input,#ptUserManagement select{width:100%;min-height:37px;background:white;border:1px solid #d5c6bd;border-radius:8px;padding:8px;font:inherit;color:#402d27}",
"#ptUserManagement .um-scroll{overflow:auto}",
"#ptUserManagement .um-table{width:100%;border-collapse:collapse;font-size:12px}",
"#ptUserManagement .um-table th{text-align:left;color:#79645d;font-weight:700;background:#f8f2ed;border-bottom:1px solid #e3d6ce;padding:10px}",
"#ptUserManagement .um-table td{padding:9px 10px;border-bottom:1px solid #eee6df;vertical-align:middle}",
"#ptUserManagement .um-table .um-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
"#ptUserManagement .um-badge{display:inline-block;padding:4px 8px;border-radius:18px;background:#e6f4e9;color:#216b46;font-size:11px;white-space:nowrap}",
"#ptUserManagement .um-badge.waiting{background:#f9f0e2;color:#8b5a24}",
"#ptUserManagement .um-message{margin:10px 0;color:#5f4b40;font-size:12px;min-height:18px}",
"#ptUserManagement .um-message.error{color:#aa3131}",
"#ptUserManagement button{white-space:nowrap}",
"#ptUserManagement .um-small{font-size:12px;color:#7c6a5e;line-height:1.55}",
"@media(max-width:680px){#ptUserManagement .um-invite{grid-template-columns:1fr}#ptUserManagement .um-table{min-width:540px}}"
].join("\n");
document.head.appendChild(style);
const roles=["admin","editor","viewer"];
let busy=false,entries=[];
const isAdmin=()=>window.ProptechSession?.role==="admin";
const el=(tag,className="",text)=>{
 const node=document.createElement(tag);if(className)node.className=className;
 if(text!==undefined)node.textContent=String(text);return node;
};
function feedback(message,error){
 const node=document.getElementById("umFeedback");if(!node)return;
 node.textContent=message||"";node.className="um-message"+(error?" error":"");
}
function makeUI(){
 section.hidden=!isAdmin();
 if(!isAdmin())return;
 section.innerHTML='<div class="um-head"><div><h3>User Management</h3><p>Invite colleagues and assign their access. Only administrators can manage users here.</p></div><button type="button" class="btn" id="umRefresh">Refresh</button></div>'+
 '<form class="um-invite" id="umInviteForm"><label>Company email<input type="email" name="email" placeholder="colleague@swedbank.se" autocomplete="off" required maxlength="250"></label>'+
 '<label>Role<select name="role"><option value="editor" selected>Editor</option><option value="viewer">Viewer</option><option value="admin">Admin</option></select></label>'+
 '<button class="btn primary" type="submit">+ Invite user</button></form>'+
 '<div class="um-message" id="umFeedback" role="status" aria-live="polite"></div>'+
 '<div id="umUsers" class="um-scroll"><p class="um-small">Loading users…</p></div>'+
 '<p class="um-small"><strong>Roles:</strong> Admin manages users and edits Tasks; Editor creates and edits Tasks; Viewer can only read. Team Directory remains the place for Owner names. Removing access does not delete Tasks.</p>';
 document.getElementById("umRefresh").addEventListener("click",load);
 document.getElementById("umInviteForm").addEventListener("submit",invite);
 renderRows();
}
function renderRows(){
 const root=document.getElementById("umUsers");if(!root)return;
 root.replaceChildren();
 if(!entries.length){root.append(el("p","um-small","No users loaded. Choose Refresh to check current access."));return}
 const table=el("table","um-table");
 const thead=el("thead"),trHead=el("tr");
 ["User","Status","Role","Actions"].forEach(name=>trHead.append(el("th","",name)));
 thead.append(trHead);table.append(thead);
 const tbody=el("tbody");
 for(const u of entries){
  const tr=el("tr"),self=u.id===window.ProptechSession?.user?.id;
  const cellEmail=el("td"),strong=el("strong","",u.email||"Unknown account");
  cellEmail.append(strong);
  if(self)cellEmail.append(el("span","um-badge","You"));
  const cellStatus=el("td"),signed=!!u.last_sign_in_at;
  cellStatus.append(el("span","um-badge"+(signed?"":" waiting"),signed?"Signed in before":u.invited_at?"Invited":"Not signed in yet"));
  const cellRole=el("td"),selector=el("select");
  selector.dataset.umRole=u.id;selector.disabled=self;
  for(const name of roles)selector.append(new Option(name[0].toUpperCase()+name.slice(1),name,name===u.role,name===u.role));
  selector.setAttribute("aria-label","Role for "+(u.email||u.id));
  cellRole.append(selector);
  const cellAction=el("td"),buttons=el("div","um-actions");
  const save=el("button","btn","Save role");save.type="button";save.disabled=self;
  save.onclick=()=>changeRole(u.id);
  const remove=el("button","btn","Remove access");remove.type="button";remove.disabled=self;
  remove.onclick=()=>removeAccess(u.id);
  buttons.append(save,remove);cellAction.append(buttons);
  tr.append(cellEmail,cellStatus,cellRole,cellAction);
  tbody.append(tr);
 }
 table.append(tbody);root.append(table);
}
async function request(action,options={}){
 const client=window.ProptechClient;
 if(!client||!isAdmin())throw Error("Please sign in as an administrator");
 const {data,error}=await client.functions.invoke("proptech-manage-users",{body:{action,...options}});
 if(error){
  let message=error.message||"Backend unavailable";
  if(error.context?.json){
   try{const detail=await error.context.json();if(detail?.error)message=detail.error}catch{}
  }
  throw Error(message);
 }
 if(data?.error)throw Error(data.error);
 return data;
}
async function load(quiet=false){
 if(!isAdmin()||busy)return;
 busy=true;if(!quiet)feedback("Loading users…",false);
 try{
  const result=await request("list");
  entries=Array.isArray(result?.users)?result.users:[];
  renderRows();if(!quiet)feedback(entries.length+" authorized user(s) loaded",false);return true;
 }catch(error){feedback(error.message,true);return false}
 finally{busy=false}
}
async function invite(e){
 e.preventDefault();if(busy)return;
 const form=e.currentTarget;
 const formData=new FormData(form);
 const email=String(formData.get("email")||"").trim().toLowerCase();
 const role=String(formData.get("role")||"editor");
 if(role==="admin"&&!confirm("Grant full administrator access to "+email+"?"))return;
 busy=true;const button=form.querySelector('button[type="submit"]');button.disabled=true;
 feedback("Sending invitation…",false);
 let resultMessage="",resultError=false;
 try{
  const result=await request("invite",{email,role});
  form.reset();
  resultMessage=result?.message||"Invitation requested. Check the recipient's mailbox.";
 }catch(error){resultMessage=error.message;resultError=true}
 finally{busy=false;button.disabled=false}
 if(await load(true))feedback(resultMessage,resultError);
}
async function changeRole(id){
 if(busy)return;
 const item=entries.find(x=>x.id===id);if(!item)return;
 const selector=section.querySelector('[data-um-role="'+id+'"]'),role=selector?.value;
 if(!roles.includes(role)||role===item.role)return feedback("Role is already "+item.role,false);
 if(!confirm("Change "+item.email+" from "+item.role+" to "+role+"?"))return;
 busy=true;feedback("Updating role…",false);
 let resultMessage="",resultError=false;
 try{const result=await request("set_role",{user_id:id,role});resultMessage=result.message||"Role updated"}
 catch(error){resultMessage=error.message;resultError=true}
 finally{busy=false}
 if(await load(true))feedback(resultMessage,resultError);
}
async function removeAccess(id){
 if(busy)return;
 const item=entries.find(x=>x.id===id);if(!item)return;
 if(!confirm("Remove backlog access for "+item.email+"? The account and Tasks remain, but the user will no longer be allowed into the backlog."))return;
 busy=true;feedback("Removing access…",false);
 let resultMessage="",resultError=false;
 try{const result=await request("remove",{user_id:id});resultMessage=result.message||"Access removed"}
 catch(error){resultMessage=error.message;resultError=true}
 finally{busy=false}
 if(await load(true))feedback(resultMessage,resultError);
}
window.addEventListener("proptech:session",()=>{makeUI();load()});
window.addEventListener("proptech:signout",()=>{entries=[];section.hidden=true;section.replaceChildren()});
if(window.ProptechSession){makeUI();load()}
})();
