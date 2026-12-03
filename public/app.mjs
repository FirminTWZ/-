const app=document.querySelector('#app'),dialog=document.querySelector('#dialog'),toast=document.querySelector('#toast');
const title='北京大学历史学系青年志愿者协会管理平台';
const approvalStates={draft:'草稿',pending:'待审核',returned:'退回修改',approved:'审核通过'};
const projectStates={...approvalStates,archived:'已归档'};
const projectHistoryStates={...projectStates,beijing_pending:'待提交志愿北京',beijing_submitted:'已提交志愿北京',established:'志愿北京已立项',finished:'已结束'};
const hourStates={draft:'草稿',pending:'待审核',returned:'退回修改',approved:'审核通过'};
const optionLabels={audience:'服务对象',category:'服务类别',checkRule:'打卡规则',recruitment:'志愿者招募范围',support:'志愿者保障'};
const editableOptionKeys=['audience','recruitment','support'];
const entityLabels={project:'项目',hour:'时长',account:'账号',config:'系统设置',export:'导出',audit:'日志',database:'数据库',volunteer:'志愿者'};
const navAdmin=[
  ['工作台',[['数据总览','','home']]],
  ['业务管理',[['项目管理','/projects','folder'],['时长管理','/hours','clock'],['志愿者管理','/volunteers','people']]],
  ['审核与申报',[['项目审核','/review-projects','review'],['时长审核','/review-hours','review'],['志愿北京申报','/beijing','send']]],
  ['统计与设置',[['数据统计','/stats','chart'],['部门管理','/accounts','people'],['系统设置','/settings','gear'],['操作日志','/logs','list']]]
];
const navBusiness=[
  ['工作台',[['业务概览','','home']]],
  ['填报业务',[['项目立项','/projects/new','plus'],['时长录入','/hours/new','clock']]],
  ['记录与进度',[['部门项目','/projects','folder'],['部门时长','/hours','list'],['审核进度','/progress','review'],['数据统计','/stats','chart']]]
];
const icons={home:'M3 9l5-5 5 5v6H3z M6 15v-4h4v4',folder:'M2 5h5l2 2h7v8H2z',clock:'M8 2a6 6 0 1 0 .01 0 M8 5v4l3 1',
  search:'M7 2a5 5 0 1 0 .01 0 M10.6 10.6l3.4 3.4',
  people:'M5 6a2 2 0 1 0 .01 0 M1 14c.5-2 2-3 4-3s3.5 1 4 3 M11 5a2 2 0 1 1 0 4 M12 11c2 0 3 1 4 3',
  review:'M3 2h10v13H3z M5 9l2 2 4-4',chart:'M2 2v13h13 M5 12V9 M8 12V6 M11 12V3',send:'M2 4l13-2-3 12-3-5-4 2V7z',
  gear:'M8 3v2 M8 12v2 M3 8h2 M11 8h2 M4 4l1 1 M11 11l1 1 M12 4l-1 1 M5 11l-1 1 M8 5a3 3 0 1 0 .01 0',
  list:'M5 4h8 M5 8h8 M5 12h8 M2 4h.1 M2 8h.1 M2 12h.1',plus:'M8 3v10 M3 8h10',menu:'M2 4h12 M2 8h12 M2 12h12',
  arrow:'M2.5 8h10.5m-4-4 4 4-4 4',switch:'M2 5h11l-3-3m4 9H3l3 3',exit:'M8 3H3v10h5m-1-5h7m-3-3 3 3-3 3',
  eye:'M1 8c3-5.3 11-5.3 14 0-3 5.3-11 5.3-14 0z M8 6a2 2 0 1 0 .01 0',
  eyeOff:'M1.5 2l13 12m-3-2.6C7.9 13.4 3 11.9 1 8a8 8 0 0 1 3-3m2.4-1C10 3.3 13.3 5 15 8a9 9 0 0 1-1.4 1.8'};
const icon=k=>'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
const e=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const numberFormat=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const dateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'});
const formatNumber=value=>numberFormat.format(value||0);
const local=value=>value?dateFormat.format(new Date(value.replace(' ','T')+'Z')):'';
const badge=(status,states=projectStates)=>'<span class="status '+e(status)+'">'+e(states[status]||status)+'</span>';
const typeText=(type)=>entityLabels[type]||type;
const btn=(caption,action,style='')=>'<button type="button" class="btn '+style+'" data-act="'+e(action)+'">'+caption+'</button>';
const link=(caption,href,style='')=>'<a class="btn '+style+'" href="'+e(href)+'">'+caption+'</a>';
const params=(values={})=>new URLSearchParams(Object.entries(values).filter(([,v])=>v!==''&&v!==undefined&&v!==null)).toString();
function withQuery(path,values) {
  const query=params(values);
  return query?path+'?'+query:path;
}
const checked=value=>value?' checked':'';
const selectOption=(value,label,selected)=>'<option value="'+e(value)+'"'+(selected?' selected':'')+'>'+e(label)+'</option>';
const options=(items,current)=>items.map(([value,label])=>selectOption(value,label,Array.isArray(current)?current.includes(value):String(current??'')===String(value))).join('');
function field(label,markup,required=false,hint='',extra='') {
  return '<label class="field '+extra+'"><span>'+e(label)+(required?' <span class="required">*</span>':'')+'</span>'+markup+(hint?'<small>'+e(hint)+'</small>':'')+'</label>';
}
function input(name,value='',type='text',attrs='') {
  return '<input name="'+e(name)+'" type="'+type+'" value="'+e(value)+'" '+attrs+'>';
}
function textarea(name,value='',attrs='') {return '<textarea name="'+e(name)+'" '+attrs+'>'+e(value)+'</textarea>';}
function select(name,items,value='',placeholder='请选择',attrs='') {
  return '<select name="'+e(name)+'" '+attrs+'>'+(placeholder?'<option value="">'+e(placeholder)+'</option>':'')+options(items,value)+'</select>';
}
function time(value) {return '<span class="time">'+e(local(value)||'—')+'</span>';}
function img(path,alt,cls='') {return '<img src="'+e(path)+'" alt="'+e(alt)+'" class="'+cls+'" data-optional>';}
function wordmark() {
  return img('/wordmark.png','北京大学历史学系','wordmark')+'<span class="institution" data-brand-fallback hidden>北京大学历史学系</span>';
}
function pagehead(h,description='',actions='') {
  return '<header class="pagehead"><div><div class="eyebrow">'+(isAdmin?'青协管理后台':'部门业务填报')+'</div><h1>'+e(h)+'</h1>'+(description?'<p>'+e(description)+'</p>':'')+'</div><div class="actions">'+actions+'</div></header>';
}
function panel(title,content,action='') {
  return '<section class="panel"><div class="panel-head"><h2>'+e(title)+'</h2>'+action+'</div>'+content+'</section>';
}
let activeSelect=null,selectSerial=0;
document.addEventListener('pointerdown',event=>{
  if(activeSelect&&!activeSelect.root.contains(event.target)) activeSelect.close();
});
function enhanceSelect(source) {
  const root=document.createElement('span');
  root.className='select-control';
  const label=source.getAttribute('aria-label')||source.closest('.field')?.firstElementChild?.textContent||'选项';
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.className='select-trigger';
  trigger.setAttribute('aria-haspopup','listbox');
  trigger.setAttribute('aria-expanded','false');
  const list=document.createElement('div');
  list.className='select-list';
  list.id='select-list-'+(++selectSerial);
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label',label);
  list.tabIndex=-1;
  list.hidden=true;
  trigger.setAttribute('aria-controls',list.id);
  source.before(root);
  source.classList.add('select-source');
  source.tabIndex=-1;
  source.setAttribute('aria-hidden','true');
  root.append(source,trigger,list);
  const sync=()=>{
    const selected=source.selectedOptions[0]?.textContent||'请选择';
    trigger.textContent=selected;
    trigger.disabled=source.disabled;
    trigger.setAttribute('aria-label',label+' '+selected);
  };
  const close=(focus=false)=>{
    list.hidden=true;
    trigger.setAttribute('aria-expanded','false');
    if(activeSelect?.root===root) activeSelect=null;
    if(focus) trigger.focus();
  };
  function open(last=false) {
    activeSelect?.close();
    sync();
    const entries=[...source.options].map((option,index)=>{
      const entry=document.createElement('button');
      entry.type='button';
      entry.tabIndex=-1;
      entry.textContent=option.textContent;
      entry.disabled=option.disabled;
      entry.setAttribute('role','option');
      entry.setAttribute('aria-selected',String(option.selected));
      entry.dataset.index=index;
      return entry;
    });
    list.replaceChildren(...entries);
    const bounds=trigger.getBoundingClientRect();
    root.classList.toggle('select-above',window.innerHeight-bounds.bottom<Math.min(270,window.innerHeight*.45)&&
      bounds.top>window.innerHeight-bounds.bottom);
    list.hidden=false;
    trigger.setAttribute('aria-expanded','true');
    activeSelect={root,close};
    const enabled=entries.filter(entry=>!entry.disabled);
    const selected=enabled.find(entry=>entry.getAttribute('aria-selected')==='true');
    (selected||(last?enabled.at(-1):enabled[0])||list).focus();
  }
  trigger.addEventListener('click',()=>list.hidden?open():close(true));
  trigger.addEventListener('keydown',event=>{
    if(!['ArrowDown','ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    open(event.key==='ArrowUp');
  });
  list.addEventListener('click',event=>{
    const option=event.target.closest('[data-index]');
    if(!option) return;
    const index=Number(option.dataset.index), changed=source.selectedIndex!==index;
    source.selectedIndex=index;
    if(changed) {
      source.dispatchEvent(new Event('input',{bubbles:true}));
      source.dispatchEvent(new Event('change',{bubbles:true}));
    }
    close(true);
  });
  list.addEventListener('keydown',event=>{
    if(event.key==='Escape'||event.key==='Tab') {
      if(event.key==='Escape') {event.preventDefault();event.stopPropagation();}
      close(true);
      return;
    }
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const choices=[...list.querySelectorAll('button:not(:disabled)')];
    const current=choices.indexOf(document.activeElement);
    const index=event.key==='Home'?0:event.key==='End'?choices.length-1:
      (current+(event.key==='ArrowDown'?1:-1)+choices.length)%choices.length;
    choices[index]?.focus();
  });
  source.addEventListener('change',sync);
  source.addEventListener('invalid',event=>{
    event.preventDefault();
    if(list.hidden) open();
  });
  sync();
}
function render(target,html) {
  if(activeSelect&&target.contains(activeSelect.root)) activeSelect.close();
  target.innerHTML=html;
  target.querySelectorAll('select:not([multiple])').forEach(enhanceSelect);
  target.querySelectorAll('img[data-optional]').forEach(image=>{
    const hide=()=>{image.hidden=true;const fallback=image.parentElement.querySelector('[data-brand-fallback]');if(fallback) fallback.hidden=false;};
    image.addEventListener('error',hide,{once:true});
    if(image.complete&&!image.naturalWidth) hide();
    const fallback=image.parentElement.querySelector('[data-brand-fallback]');
    if(fallback&&image.naturalWidth) fallback.hidden=true;
    if(fallback) image.addEventListener('load',()=>{fallback.hidden=true;},{once:true});
  });
}
function notify(message,success=true) {
  toast.textContent=message;
  toast.className=success?'success':'error';
  clearTimeout(notify.timer);
  notify.timer=setTimeout(()=>toast.textContent='',6500);
}
function errorAt(target,message) {
  target.textContent=message;
  target.hidden=!message;
}
function ask({title,body='',confirm='确认',prompt='',hint='',required=false}) {
  return new Promise(resolve=>{
    render(dialog,'<form method="dialog" class="dialog-body"><h2 id="dialog-title">'+e(title)+'</h2>'+body+
      (prompt?field(prompt,textarea('note','','maxlength="2000" '+(required?'required':'')),required,hint):'')+
      '<div class="actions"><button class="btn" value="cancel" formnovalidate>取消</button><button class="btn primary" value="ok">'+e(confirm)+'</button></div></form>');
    dialog.returnValue='';
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='ok'?{note:dialog.querySelector('[name=note]')?.value||''}:null),{once:true});
    dialog.showModal();
  });
}
function chooseProjectSubmission(prefillCount=0) {
  return new Promise(resolve=>{
    const direct=prefillCount?'沿用预填并提交':'不预填，直接提交';
    render(dialog,'<form method="dialog" class="dialog-body"><h2 id="dialog-title">提交项目审核</h2>'+
      '<p>提交后，项目将由管理端审核。你可以先预填时长，项目通过后再进入时长审核。</p>'+
      (prefillCount?'<p>此项目已有 '+formatNumber(prefillCount)+' 条预填记录。</p>':'')+
      '<div class="actions"><button class="btn" value="cancel" autofocus>取消</button>'+
      '<button class="btn" value="direct">'+direct+'</button>'+
      '<button class="btn primary" value="prefill">'+(prefillCount?'检查预填时长':'先预填时长')+'</button></div></form>');
    dialog.returnValue='';
    dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true});
    dialog.showModal();
  });
}
const projectPrefillForSubmission=id=>base+'/projects/'+id+'/prefill?submit=1';
function showDialog(heading,body) {
  render(dialog,'<form method="dialog" class="dialog-body"><h2 id="dialog-title">'+e(heading)+'</h2>'+body+'<div><button class="btn">关闭</button></div></form>');
  dialog.showModal();
}
function data(form) {return Object.fromEntries(new FormData(form));}
function onActions(root,callbacks) {
  root.addEventListener('click',async event=>{
    const button=event.target.closest('[data-act]');
    if(!button||!root.contains(button)||button.disabled) return;
    const [action,...args]=button.dataset.act.split('|');
    if(!callbacks[action]) return;
    event.preventDefault();
    button.disabled=true;
    try {await callbacks[action](...args,button);} catch(error) {notify(error.message,false);}
    finally {button.disabled=false;}
  });
}
let user,ctx,isAdmin=false,mode='business',base='/business',path='',q={},content;
const segment=()=>location.pathname.replace(/\/$/,'')||'/';
const url=(resource,query)=>withQuery('/api/'+mode+'/'+resource,query);
async function api(resource,{method='GET',body,raw,headers={},signal}={}) {
  const opts={method,headers:{...headers},signal};
  const deadline=method==='GET'?AbortSignal.timeout(12000):null;
  if(deadline) opts.signal=signal?AbortSignal.any([signal,deadline]):deadline;
  if(method!=='GET'&&user?.csrf) opts.headers['x-csrf-token']=user.csrf;
  if(body!==undefined) {opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body);}
  if(raw!==undefined) opts.body=raw;
  let res,result;
  try {
    res=await fetch(resource,opts);
    result=res.headers.get('content-type')?.includes('application/json')?await res.json():null;
  } catch(error) {
    if(deadline?.aborted&&!signal?.aborted) throw new Error('加载超时，请刷新页面重试');
    throw error;
  }
  if(res.status===401&&resource!=='/api/login'&&resource!=='/api/me') {
    location.replace('/login');
    throw new Error('会话已结束，请重新登录');
  }
  if(!res.ok||!result) throw new Error(result?.error||'请求失败，请重试');
  return result;
}
const get=(resource,query)=>api(url(resource,query));
const post=(resource,body,method='POST')=>api(url(resource),{method,body});
async function loadContext() {return ctx??=await get('context');}
function filters(fields,page=location.pathname,staticValues={}) {
  return '<form class="filters" method="get" action="'+e(page)+'">'+Object.entries(staticValues).map(([key,v])=>input(key,v,'hidden')).join('')+
    fields.join('')+'<div class="actions"><button class="btn primary" type="submit">查询</button>'+link('重置',withQuery(page,staticValues))+'</div></form>';
}
const search=(label='搜索',key='q',placeholder='')=>field(label,input(key,q[key],'search','placeholder="'+e(placeholder)+'"'));
const dateField=(label,name)=>field(label,input(name,q[name],'date'));
const depItems=()=>ctx.departments.map(d=>[d.id,d.name]);
const departmentFilter=()=>isAdmin?field('所属部门',select('department',depItems(),q.department,'全部部门')):'';
function simpleTable(headers,rows,empty='暂无记录') {
  if(!rows.length) return '<div class="empty">'+e(empty)+'</div>';
  return '<div class="table-wrap"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+x+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(c=>'<tr>'+c.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function table(rows,cols,{selectable=false,actions=null,extra='',caption='记录'}={}) {
  const sortLink=(label,key)=>key?'<a href="'+e(withQuery(location.pathname,{...q,sort:key,dir:q.sort===key&&q.dir!=='desc'?'desc':'asc',page:1}))+'">'+e(label)+
    (q.sort===key?(q.dir==='desc'?' ↓':' ↑'):' ↕')+'</a>':e(label);
  const cell=(column,row)=>column.render?column.render(row):e(row[column.key]??'—');
  const rowCells=rows.items.map(r=>[
    ...(selectable?['<input type="checkbox" class="row-check" value="'+e(r.id)+'" data-version="'+e(r.version)+'" aria-label="选择记录 '+e(r.id)+'">']:[]),
    ...cols.map(c=>cell(c,r)),...(actions?['<div class="actions nowrap">'+actions(r)+'</div>']:[])
  ]);
  const pg=(label,page)=>link(label,withQuery(location.pathname,{...q,page}),'small');
  return (extra?'<div class="toolbar"><div class="actions">'+extra+'</div>'+(selectable?'<small id="selected-count">已选择 0 条</small>':'')+'</div>':'')+
    simpleTable([...(selectable?['<input type="checkbox" id="select-all" aria-label="选择当前页">']:[]),...cols.map(c=>sortLink(c.label,c.key)),...(actions?['操作']:[])],rowCells)+
    '<div class="pager"><span>共 '+rows.total+' 条'+e(caption)+' · '+rows.page+'/'+rows.pages+' 页</span>'+(rows.page>1?pg('上一页',rows.page-1):'')+
    (rows.page<rows.pages?pg('下一页',rows.page+1):'')+(rows.total>20?'<span>每页</span>'+[20,50,100].map(n=>link(String(n),withQuery(location.pathname,{...q,size:n,page:1}),'small '+(rows.size===n?'primary':''))).join(''):'')+'</div>';
}
function selection(root=content) {
  const current=()=>[...root.querySelectorAll('.row-check:checked')].map(item=>({id:Number(item.value),version:Number(item.dataset.version)}));
  root.onchange=event=>{
    const selectAll=root.querySelector('#select-all');
    if(event.target===selectAll) root.querySelectorAll('.row-check').forEach(c=>{c.checked=selectAll.checked;});
    if(event.target.id==='select-all'||event.target.classList.contains('row-check')) {
      const count=current().length, total=root.querySelectorAll('.row-check').length;
      selectAll.checked=count===total;
      selectAll.indeterminate=count>0&&count<total;
      const label=root.querySelector('#selected-count');
      if(label) label.textContent='已选择 '+count+' 条';
    }
  };
  return current;
}
function showLogin() {
  render(app,'<main class="login"><section class="login-brand">'+
    '<div class="login-wordmark">'+wordmark()+'</div>'+
    '<h1>青年志愿者协会<br>管理平台</h1><p class="login-caption">'+e(title)+'</p></section>'+
    '<section class="login-main"><div class="login-card">'+
    '<header><div class="eyebrow">北京大学历史学系</div><h2>登录管理平台</h2></header>'+
    '<form id="login-form">'+field('部门账号',input('username','','text','autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" required'),true)+
    '<div class="field"><label for="login-password">密码 <span class="required">*</span></label><div class="password-control">'+
    input('password','','password','id="login-password" autocomplete="current-password" required')+
    '<button type="button" class="login-reveal" aria-controls="login-password" aria-label="显示密码" title="显示密码">'+icon('eye')+'</button></div></div>'+
    '<p class="error" id="login-error" role="alert" hidden></p><button type="submit" class="btn primary">登录</button></form>'+
    '<small>请使用青年志愿者协会分配的部门账号。</small></div></section></main>');
  const form=document.querySelector('#login-form'), reveal=form.querySelector('.login-reveal');
  const password=form.elements.password, submit=form.querySelector('[type=submit]');
  reveal.addEventListener('click',()=>{
    const show=password.type==='password';
    password.type=show?'text':'password';
    const label=show?'隐藏密码':'显示密码';
    reveal.setAttribute('aria-label',label);
    reveal.title=label;
    reveal.innerHTML=icon(show?'eyeOff':'eye');
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(submit.disabled) return;
    submit.disabled=true;
    errorAt(document.querySelector('#login-error'),'');
    try {
      user=await api('/api/login',{method:'POST',body:data(form)});
      location.assign(user.must_change?'/account':user.admin?'/choose':'/business');
    } catch(error) {errorAt(document.querySelector('#login-error'),error.message);}
    finally {submit.disabled=false;}
  });
}
async function logout() {
  await api('/api/logout',{method:'POST',body:{}});
  location.assign('/login');
}
function entryCard({variant,heading,description,route,action,glyph,links}) {
  return '<section class="entry-card '+variant+'"><span class="entry-icon">'+icon(glyph)+'</span>'+
    '<h2>'+heading+'</h2><p>'+description+'</p>'+link(action+icon('arrow'),route,'entry-go')+
    '<nav aria-label="'+heading+'快捷入口" class="entry-links">'+links.map(([label,href])=>'<a href="'+href+'">'+label+'</a>').join('')+'</nav></section>';
}
function showChoose() {
  render(app,'<div class="entry"><div class="entry-banner"><header class="entry-wrap entry-top">'+
    '<div class="entry-wordmark">'+wordmark()+'</div><div class="actions">'+link('部门账号设置','/account','entry-utility')+
    btn(icon('exit')+'退出登录','logout','entry-utility')+'</div></header>'+
    '<div class="entry-wrap entry-heading"><h1>志愿服务工作入口</h1>'+
    '<div class="entry-department">'+icon('people')+'<span>当前部门<strong>'+e(user.department)+'</strong></span></div></div></div>'+
    '<main class="entry-wrap entry-options">'+entryCard({variant:'entry-admin',heading:'管理后台',description:'审核全系项目与时长，管理部门账号和志愿北京申报。',
      route:'/admin',action:'进入管理后台',glyph:'review',links:[['项目审核','/admin/review-projects'],['时长审核','/admin/review-hours'],['部门管理','/admin/accounts']]})+
    entryCard({variant:'entry-business',heading:'业务填报端',description:'填报青协本部门项目与志愿时长，跟进审核结果。',
      route:'/business',action:'进入业务填报端',glyph:'folder',links:[['项目立项','/business/projects/new'],['时长录入','/business/hours/new'],['审核进度','/business/progress']]})+
    '</main></div>');
  onActions(app,{logout});
}
function passwordForm() {
  return '<form id="password-form" class="stack">'+
    field('部门账号',input('username',user.username,'text','readonly autocomplete="username"'))+
    field('当前密码',input('oldPassword','','password','required autocomplete="current-password"'),true)+
    field('新密码',input('password','','password','required minlength="8" autocomplete="new-password"'),true,'至少 8 个字符。修改后需重新登录。')+
    field('确认新密码',input('again','','password','required minlength="8" autocomplete="new-password"'),true)+
    '<p class="error" id="password-error" role="alert" hidden></p><div class="actions"><button class="btn primary">保存密码</button></div></form>';
}
function wirePassword() {
  const form=document.querySelector('#password-form');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const values=data(form),submit=form.querySelector('button');
    if(submit.disabled) return;
    if(values.password!==values.again) {errorAt(document.querySelector('#password-error'),'两次输入的新密码不同');return;}
    submit.disabled=true;
    try {await api('/api/password',{method:'POST',body:values});sessionStorage.setItem('password-changed','1');location.assign('/login');}
    catch(error) {errorAt(document.querySelector('#password-error'),error.message);}
    finally {submit.disabled=false;}
  });
}
function showAccount() {
  const required=user.must_change;
  render(app,'<main class="choose account-page"><header class="pagehead"><div><h1>'+(required?'首次登录请修改密码':'部门账号设置')+'</h1><p>'+
    e(user.department)+(required?' · 更新临时密码后，请使用新密码重新登录。':'')+'</p></div></header>'+
    panel('修改部门密码',passwordForm())+
    '<div class="actions subsection">'+(required?'':link(user.admin?'返回工作入口':'返回工作台',user.admin?'/choose':'/business'))+
    btn('退出登录','logout')+'</div></main>');
  wirePassword();onActions(app,{logout});
}
function shell() {
  const nav=isAdmin?navAdmin:navBusiness;
  const active=nav.some(([,items])=>items.some(([,route])=>path===route))?path:('/'+path.split('/')[1]);
  const workspace=isAdmin?'青协管理后台':'部门业务填报';
  render(app,'<div class="shell"><aside class="sidebar" id="sidebar">'+
    '<a class="brand" href="'+base+'">'+wordmark()+'</a><div class="mode-label">'+workspace+'</div>'+
    '<nav aria-label="主导航">'+nav.map(([heading,items])=>'<div class="nav-group"><p>'+heading+'</p><div class="nav">'+items.map(([label,route,glyph])=>
      '<a href="'+base+route+'"'+(active===route?' aria-current="page"':'')+'>'+icon(glyph)+e(label)+'</a>').join('')+'</div></div>').join('')+'</nav>'+
    '<nav class="nav workspace-switch" aria-label="账号与工作入口"><a href="'+base+'/profile"'+
    (path==='/profile'?' aria-current="page"':'')+'>'+icon('gear')+'部门账号设置</a>'+
    (user.admin?'<a href="/choose">'+icon('switch')+'切换工作入口</a>':'')+'</nav>'+
    '</aside><button type="button" class="nav-overlay" data-act="close-menu" tabindex="-1" aria-label="关闭导航"></button>'+
    '<main class="main"><header class="topbar"><div class="topbar-start">'+
    '<button type="button" class="btn menu-toggle" data-act="menu" aria-controls="sidebar" aria-expanded="false">'+icon('menu')+'菜单</button>'+
    '<span class="topbar-workspace">'+workspace+'</span></div><div class="identity"><span class="identity-department">'+e(user.department)+'</span>'+
    link(icon('gear')+'部门账号',base+'/profile','small account-link')+btn(icon('exit')+'退出','logout','small')+'</div></header>'+
    '<div id="content" class="content"></div></main></div>');
  content=document.querySelector('#content');
  const root=app.querySelector('.shell'), toggle=root.querySelector('.menu-toggle');
  function setMenu(open) {
    root.classList.toggle('nav-open',open);
    toggle.setAttribute('aria-expanded',String(open));
    (open?root.querySelector('.sidebar a'):toggle).focus();
  }
  onActions(app,{logout,menu:()=>setMenu(!root.classList.contains('nav-open')),'close-menu':()=>setMenu(false)});
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&root.classList.contains('nav-open')) setMenu(false);
  });
}
function bars(data,key,unit='') {
  if(!data.length) return '<div class="empty">暂无统计数据</div>';
  const max=Math.max(1,...data.map(item=>item[key]));
  return '<div class="bars">'+data.map(d=>'<div class="bar-row"><span>'+e(d.label)+'</span><progress value="'+d[key]+'" max="'+max+
    '" aria-label="'+e(d.label)+'"></progress><strong>'+formatNumber(d[key])+e(unit)+'</strong></div>').join('')+'</div>';
}
function metric(label,value,href='',accent=false) {
  const v='<div class="value">'+formatNumber(value)+'</div>';
  const body='<span class="metric-label">'+e(label)+(href?icon('arrow'):'')+'</span>'+v;
  const className='metric'+(accent?' accent':'');
  return href?'<a class="'+className+'" href="'+href+'">'+body+'</a>':'<div class="'+className+'">'+body+'</div>';
}
async function dashboard() {
  const d=await get('dashboard');
  const pr=base+(isAdmin?'/review-projects':'/projects?status=pending'),hr=base+(isAdmin?'/review-hours':'/hours?status=pending');
  const metrics=[['项目总数',d.totalProjects,base+'/projects'],['待审核项目',d.pendingProjects,pr,true],
    ['审核通过项目',d.approvedProjects],['退回修改项目',d.returnedProjects,base+'/projects?status=returned'],
    ['已审核时长（小时）',d.hours],['待审核时长记录',d.pendingHours,hr,true],['志愿者参与人次',d.visits],['有编号去重人数',d.people]];
  const projectRows=d.recentProjects.map(p=>['<a href="'+base+'/projects/'+p.id+'">'+e(p.name)+'</a>',e(p.short),badge(p.status),time(p.updated_at)]);
  const hourRows=d.recentHours.map(h=>['<a href="'+base+'/hours/'+h.id+'">'+e(h.volunteer_name)+'</a>',e(h.project_name),formatNumber(h.hours),badge(h.status,hourStates)]);
  render(content,'<header class="dashboard-banner"><div><h1>'+(isAdmin?'数据总览':'部门工作台')+'</h1><p'+(isAdmin?'':' class="dashboard-department"')+'>'+e(isAdmin?'全系志愿服务项目、时长及审核进度':user.department)+'</p></div>'+
    '<div class="actions">'+link(icon('plus')+'新增项目',base+'/projects/new','dashboard-primary')+
    link(icon('clock')+'录入时长',base+'/hours/new','dashboard-secondary')+'</div></header>'+
    (d.announcement?'<p class="notice dashboard-notice">'+e(d.announcement)+'</p>':'')+
    '<div class="stats dashboard-stats">'+metrics.map(x=>metric(...x)).join('')+'</div>'+
    '<div class="stack"><div class="cols">'+panel('近期项目',simpleTable(['活动名称','部门','状态','更新时间'],projectRows,'暂无项目'),link('全部项目',base+'/projects','small'))+
    panel('近期时长记录',simpleTable(['志愿者','活动名称','小时','状态'],hourRows,'暂无时长记录'),link('全部记录',base+'/hours','small'))+'</div>'+
    (isAdmin?'<div class="cols">'+panel('各部门项目数量',bars(d.department.filter(row=>row.projectCount>0),'projectCount'))+
      panel('各部门已审核时长',bars(d.department.filter(row=>row.hours>0),'hours',' 小时'))+'</div>':'')+
    (isAdmin?panel('最近操作',simpleTable(['时间','操作人','行为','对象'],d.recentLogs.map(r=>[time(r.at),e(r.actor_name),e(r.action),e(typeText(r.entity))])),link('操作日志',base+'/logs','small')):'')+'</div>');
}
const dateSpan=p=>[p.service_first,p.service_last].filter((v,i,a)=>v&&(i===0||v!==a[0])).join(' 至 ')||'—';
const editable=status=>['draft','returned'].includes(status);
const auditLabel=(s,states)=>e(states[s]||s||'创建');
function historyTable(history,states) {
  return simpleTable(['操作时间','操作人','状态变更','审核意见'],history.map(h=>[time(h.at),e(h.display_name),
    auditLabel(h.from_status,states)+' → '+auditLabel(h.to_status,states),e(h.note||'—')]));
}
const actionNames={approved:'审核通过',returned:'退回修改',archived:'归档',pending:'提交审核'};
async function reviewBatch(resource,status,items) {
  if(!items.length) throw new Error('请先选择要处理的记录');
  const caption=actionNames[status], result=await ask({title:caption,body:'<p>确认对选中的 '+items.length+' 条记录执行「'+caption+'」？</p>',
    prompt:status==='pending'||status==='archived'?'':'审批意见',hint:'审批意见可以留空',confirm:caption});
  if(!result) return;
  await post(resource+'/batch',{items,status,note:result.note});
  notify('已处理 '+items.length+' 条记录');
  await refresh();
}
let actionsRoot;
function mountActions(callbacks) {
  actionsRoot?.abort();
  actionsRoot=new AbortController();
  content.addEventListener('click',async event=>{
    const button=event.target.closest('[data-act]');
    if(!button||button.disabled||!content.contains(button)) return;
    const [action,...args]=button.dataset.act.split('|');
    if(!callbacks[action]) return;
    event.preventDefault();button.disabled=true;
    try {await callbacks[action](...args,button);} catch(error){notify(error.message,false);}
    finally {button.disabled=false;}
  },{signal:actionsRoot.signal});
}
function activeActions(resource,row,reviewing=false) {
  const hour=resource==='hours';
  const open=link('详情',base+'/'+resource+'/'+row.id,'small');
  const edit=(isAdmin||editable(row.status))?link('编辑',base+'/'+resource+'/'+row.id+'/edit','small'):'';
  const approve=isAdmin&&row.status==='pending'?btn('通过','review|approved|'+row.id+'|'+row.version,'small'):'';
  const ret=isAdmin&&row.status==='pending'?btn('退回','review|returned|'+row.id+'|'+row.version,'small'):'';
  const del=isAdmin&&!reviewing?btn(hour?'删除':'删除 / 归档','remove|'+row.id+'|'+row.version,'danger small'):'';
  return open+edit+approve+ret+del;
}
async function removeRecord(resource,id,version) {
  const h=resource==='hours', item=h?null:await get('projects/'+id);
  const title=h?'删除时长记录':'删除或归档项目';
  const text=h?'确认删除该条时长记录？如已审核通过，正式时长将重新计算。':
    '确认处理「'+item.name+'」？'+(item.linkedHours?'该项目关联 '+item.linkedHours+' 条时长记录，将归档项目并保留时长与操作记录。':
      '从未提交且没有业务记录的草稿可彻底删除，其余项目将归档。');
  if(!await ask({title,body:'<p>'+e(text)+'</p>',confirm:h?'删除':'确认处理'})) return;
  await post(resource+'/'+id,{version},'DELETE');
  notify(h?'该条时长已删除':'项目已处理');
  if(path.endsWith('/'+id)) location.assign(base+'/'+resource);else await refresh();
}
const reviewTabs=(reviewing,status)=>{
  if(!reviewing) return '';
  const settings=[['待审核','pending'],['已通过','approved'],['已退回','returned']];
  return '<div class="actions subsection">'+settings.map(([label,value])=>link(label,withQuery(location.pathname,{...q,status:value,page:1}),status===value?'primary':'')).join('')+'</div><br>';
};
async function projectList({reviewing=false,beijing=false}={}) {
  const resource='projects', status=q.status||(reviewing?'pending':'');
  const [result]=await Promise.all([get(resource,{...q,status,...(beijing?{formal:'1'}:{})}),isAdmin&&loadContext()]);
  const toolbar=beijing?'':(isAdmin?
    (status==='pending'||!reviewing?btn('批量通过','batch|approved')+btn('批量退回','batch|returned'):'')+
    (!reviewing?btn('批量归档','batch|archived'):''):btn('批量提交','batch|pending'));
  const fields=[search('活动名称或项目编号','q','输入名称或编号'),departmentFilter(),
    !reviewing?field('审批状态',select('status',Object.entries(projectStates),status,'全部状态')):'',
    dateField('服务开始日期','from'),dateField('服务截止日期','to'),
    dateField('创建日期起','createdFrom'),dateField('创建日期止','createdTo'),search('提交人','submitter')];
  const columns=[
    {label:'项目编号',key:'id',render:r=>'<span class="nowrap">'+e(r.number)+'</span>'},
    {label:'活动名称',key:'name',render:r=>'<a href="'+base+(beijing?'/beijing/':'/projects/')+r.id+'">'+e(r.name)+'</a>'},
    ...(isAdmin?[{label:'所属部门',key:'department',render:r=>e(r.short)}]:[]),
    {label:'审批状态',key:'status',render:r=>badge(r.status)},{label:'服务日期',key:'service_first',render:r=>e(dateSpan(r))},
    {label:'提交人',key:'submitter'},{label:'提交时间',key:'submitted_at',render:r=>time(r.submitted_at)},
    {label:'创建时间',key:'created_at',render:r=>time(r.created_at)}
  ];
  const exportLink=link('导出 Excel',url('export/'+(beijing?'beijing':'projects'),{...q,status,...(beijing?{formal:'1'}:{})}));
  const heading=beijing?'志愿北京申报':reviewing?'项目审核':isAdmin?'项目管理':'部门项目';
  render(content,pagehead(heading,beijing?'生成字段表和图片资料包，供管理员在志愿北京人工申报。':'',
    (!reviewing&&!beijing?link(icon('plus')+'新增项目',base+'/projects/new','primary'):'')+exportLink)+
    '<section class="panel">'+reviewTabs(reviewing,status)+filters(fields,location.pathname,reviewing?{status}:{})+
    table(result,columns,{selectable:!!toolbar,extra:toolbar,
      actions:r=>beijing?link('申报预览',base+'/beijing/'+r.id,'small')+link('资料包',url('export/package',{project:r.id}),'small'):
        activeActions(resource,r,reviewing)})+'</section>');
  const selected=selection();
  mountActions({batch:status=>reviewBatch(resource,status,selected()),review:(status,id,v)=>reviewBatch(resource,status,[{id,version:v}]),
    remove:(id,v)=>removeRecord(resource,id,v)});
}
function projectGallery(project,removable=false) {
  const entries=[...(project.poster?[[project.poster,'活动海报','poster']]:[]),...project.pictures.map((id,index)=>[id,'活动图片 '+(index+1),'picture'])];
  return '<div class="gallery">'+entries.map(([id,label,kind])=>'<figure><a href="'+url('media/'+id)+'" target="_blank" rel="noopener">'+
    '<img src="'+url('media/'+id)+'" alt="'+e(label)+'"></a><small>'+e(label)+'</small>'+
    (removable?btn('移除', 'drop-media|'+kind+'|'+id,'small'):'')+'</figure>').join('')+'</div>';
}
function projectDescription(project,fields) {
  const rows=items=>'<dl class="preview-list">'+items.map(([label,value])=>'<dt>'+e(label)+'</dt><dd>'+e(value||value===0?value:'—')+'</dd>').join('')+'</dl>';
  const training=fields.findIndex(([label])=>label==='是否需要观看培训视频');
  return '<div class="stack"><section><h3>基本信息</h3><br>'+rows(fields.slice(0,training))+'</section>'+
    '<section class="subsection"><h3>活动海报及图片</h3>'+projectGallery(project)+(project.poster||project.pictures.length?'':'<p class="muted">暂无图片</p>')+'</section>'+
    '<section class="subsection"><h3>岗位信息</h3>'+simpleTable(['排序','岗位名称','人数','岗位描述','年龄范围'],
      project.positions.map(p=>[p.seq,e(p.name),p.headcount,e(p.description),p.age_min+'–'+p.age_max+' 岁']))+'</section>'+
    '<section class="subsection"><h3>培训信息</h3>'+rows(fields.slice(training))+'</section></div>';
}
function publicProjectFields(p) {
  const f=p.fields;
  const service=f.serviceMode==='dates'?f.days.map(d=>d.date+' '+d.start+'–'+d.end).join('\n'):[f.rangeStart,f.rangeEnd].filter(Boolean).join(' 至 ').replaceAll('T',' ');
  return [['活动名称',p.name],['服务对象',f.audience.join('、')],['区域',f.region],['地点',f.location],['服务类别',f.category.join('、')],
    ['服务时间',service],['报名起止时间',[f.registrationStart,f.registrationEnd].filter(Boolean).join(' 至 ').replaceAll('T',' ')],
    ['打卡规则',f.checkRule.join('、')],['志愿者招募范围',f.recruitment.join('、')],['志愿者保障',f.support.join('、')],
    ['活动描述',f.description],['是否需要观看培训视频',f.training?'是':'否'],['志愿北京项目编号',f.beijingCode]];
}
function projectHourTable(records,anchor) {
  const rows=records.items.map(h=>[e(h.activity_date),'<a href="'+base+'/hours/'+h.id+'">'+e(h.volunteer_name)+'</a>',
    e(h.volunteer_number??'—'),formatNumber(h.hours),badge(h.status,hourStates)]);
  const jump=(label,page)=>link(label,withQuery(location.pathname,{...q,hourPage:page})+'#'+anchor,'small');
  return simpleTable(['活动日期','志愿者姓名','志愿者编号','志愿时长（小时）','审批状态'],rows,'该项目暂无时长记录')+
    (records.pages>1?'<div class="pager"><span>第 '+records.page+' / '+records.pages+' 页</span>'+
      (records.page>1?jump('上一页',records.page-1):'')+(records.page<records.pages?jump('下一页',records.page+1):'')+'</div>':'');
}
function projectHourPanel(project) {
  const {hours,approved,records}=project.hourSummary;
  return '<div id="project-hours">'+panel('志愿时长明细',
    '<dl class="project-hours-summary"><div><dt>总志愿时长（已审核通过）</dt><dd>'+formatNumber(hours)+' <small>小时</small></dd></div>'+
    '<div><dt>已审核通过记录</dt><dd>'+formatNumber(approved)+' <small>条</small></dd></div>'+
    '<div><dt>全部明细</dt><dd>'+formatNumber(records.total)+' <small>条</small></dd></div></dl>'+
    projectHourTable(records,'project-hours'),
    link('导出时长 Excel',url('export/project-hours',{project:project.id})))+'</div>';
}
async function projectDetail(id,beijing=false) {
  const item=beijing?await get('beijing/'+id,{volunteers:q.volunteers,hourPage:q.hourPage}):
    {project:await get('projects/'+id,isAdmin?{hours:'1',hourPage:q.hourPage}:undefined)};
  const p=item.project;
  const fields=item.fields||publicProjectFields(p);
  const caption=p.number+' · '+p.department+' · '+projectStates[p.status];
  const withVolunteers=q.volunteers!=='0';
  const downloadUrl=type=>url('export/'+type,{project:p.id,volunteers:q.volunteers});
  const prefillable=!isAdmin&&['draft','pending','returned'].includes(p.status);
  const buttons=beijing?link('导出申报信息',downloadUrl('beijing'),'primary')+
    link('下载申报资料包',downloadUrl('package'))+link('项目详情',base+'/projects/'+p.id):
    activeActions('projects',p).replace(link('详情',base+'/projects/'+p.id,'small'),'')+
    (!isAdmin&&editable(p.status)?btn('提交审核','submit-project','primary'):'')+
    (isAdmin?link('申报预览',base+'/beijing/'+p.id):'');
  render(content,pagehead(beijing?'申报预览 · '+p.name:p.name,caption,buttons)+'<div class="stack">'+
    panel(beijing?'志愿北京申报资料':'项目资料',projectDescription(p,fields),
      beijing?'<label class="switch declaration-toggle"><input type="checkbox" id="include-volunteers"'+checked(withVolunteers)+
        '>显示并下载志愿者信息</label>':'')+
    (p.hourSummary?projectHourPanel(p):'')+
    (prefillable||p.prefillCount?panel('预填志愿时长',
      '<p>已预填 '+formatNumber(p.prefillCount)+' 条。项目审核通过后，这些记录将进入时长待审核。</p>',
      prefillable?link(p.prefillCount?'编辑预填时长':'预填时长（可选）',base+'/projects/'+p.id+'/prefill'):''):'')+
    (!beijing?(p.hourSummary?'':panel('关联志愿服务时长','<p class="muted">项目关联 '+p.linkedHours+' 条历史记录。</p>',
      link('查看时长明细',withQuery(base+'/hours',{project:p.id}),'small')))+panel('审核与状态记录',historyTable(p.history,projectHistoryStates)):
      '<div id="project-volunteers"'+(withVolunteers?'':' hidden')+'>'+
        (item.volunteerRecords?panel('志愿者信息',projectHourTable(item.volunteerRecords,'project-volunteers')):'')+'</div>')+'</div>');
  if(['#project-hours','#project-volunteers'].includes(location.hash))
    content.querySelector(location.hash)?.scrollIntoView();
  if(beijing) {
    const control=content.querySelector('#include-volunteers'), people=content.querySelector('#project-volunteers');
    const exports=content.querySelectorAll('.pagehead a[href*="/export/"]');
    let records=item.volunteerRecords;
    control.addEventListener('change',async()=>{
      people.hidden=!control.checked;
      if(control.checked) delete q.volunteers;
      else q.volunteers='0';
      history.replaceState(null,'',withQuery(location.pathname,q)+(control.checked?location.hash:''));
      exports.forEach((a,i)=>a.href=downloadUrl(i===0?'beijing':'package'));
      if(!control.checked||records) return;
      control.disabled=true;
      people.textContent='正在加载志愿者信息…';
      try {
        records=(await get('beijing/'+id,{hourPage:q.hourPage})).volunteerRecords;
        render(people,panel('志愿者信息',projectHourTable(records,'project-volunteers')));
      } catch(error) {errorAt(people,error.message);}
      finally {control.disabled=false;}
    });
  }
  mountActions({
    'submit-project':async()=>{
      const choice=await chooseProjectSubmission(p.prefillCount);
      if(choice==='prefill') location.assign(projectPrefillForSubmission(p.id));
      if(choice==='direct') {
        await post('projects/batch',{items:[{id:p.id,version:p.version}],status:'pending'});
        notify('项目已提交审核');
        await refresh();
      }
    },
    review:(status,id,version)=>reviewBatch('projects',status,[{id,version}]),remove:(id,v)=>removeRecord('projects',id,v)
  });
}
async function projectPrefill(id) {
  const resource='projects/'+id+'/prefill', p=await get(resource);
  const detail=base+'/projects/'+id;
  const submit=q.submit==='1'&&editable(p.status);
  const columns=[['活动日期','activity_date','date'],['志愿者姓名','volunteer_name','text','maxlength="100"'],
    ['志愿者编号（选填）','volunteer_number','text','maxlength="80"'],
    ['时长（小时）','hours','number','min="0" max="24" step="0.01"']];
  const row=(record={})=>'<tr>'+columns.map(([label,name,type,attrs=''])=>'<td data-label="'+label+'">'+
    input(name,record[name]??'',type,'aria-label="'+label+'" '+attrs+
      (type==='date'?' min="'+e(p.service_first)+'" max="'+e(p.service_last)+'"':''))+'</td>').join('')+
    '<td>'+btn('移除','prefill-remove','small danger')+'</td></tr>';
  const body=p.editable?'<p class="prefill-hint">'+(submit?'保存后，项目将进入待审核。项目获批后，预填记录会自动提交时长审核。':
    '可选。项目获批后，已保存的记录会自动提交时长审核。')+'</p>'+
    (!p.service_first?'<p class="error">请先在项目中填写服务日期。</p>':'')+
    '<form id="prefill-form"><div class="table-wrap hour-entry-table prefill-table"><table><thead><tr>'+
    columns.map(([label])=>'<th scope="col">'+label+'</th>').join('')+'<th scope="col">操作</th></tr></thead>'+
    '<tbody>'+((p.rows.length?p.rows:[{}]).map(row).join(''))+'</tbody></table></div>'+
    '<p class="error" id="prefill-error" role="alert" hidden></p><div class="hour-entry-footer">'+btn('添加一行','prefill-add')+
    '<div class="actions">'+link('返回项目',detail)+'<button class="btn primary" type="submit">'+
      (submit?'保存时长并提交项目':'保存预填时长')+'</button></div></div></form>':
    '<p>该项目已完成审核。</p>'+link('前往时长录入',base+'/hours/new');
  render(content,pagehead('预填志愿时长',p.number+' · '+p.name,link('项目详情',detail))+panel('志愿者与时长',body));
  if(!p.editable) return;
  const form=content.querySelector('#prefill-form'), rows=form.querySelector('tbody'), save=form.querySelector('[type=submit]');
  mountActions({
    'prefill-add':()=>{
      if(rows.children.length>=2000) throw new Error('最多可预填 2000 条时长记录');
      rows.insertAdjacentHTML('beforeend',row());
      rows.lastElementChild.querySelector('input').focus();
    },
    'prefill-remove':button=>{
      button.closest('tr').remove();
      if(!rows.children.length) rows.insertAdjacentHTML('beforeend',row());
    }
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(save.disabled) return;
    const values=[...rows.children].map(tr=>Object.fromEntries([...tr.querySelectorAll('input')].map(i=>[i.name,i.value.trim()])))
      .filter(record=>Object.values(record).some(value=>value!==''));
    save.disabled=true;
    errorAt(form.querySelector('#prefill-error'),'');
    try {
      await post(resource,{version:p.version,rows:values,...(submit?{submit:true}:{})},'PUT');
      location.assign(detail);
    } catch(error) {
      const target=form.querySelector('#prefill-error');
      errorAt(target,error.message);
      target.scrollIntoView({block:'nearest'});
    } finally {save.disabled=false;}
  });
}
function defaultProject() {
  return {name:'',department_id:user.department_id,status:'draft',positions:[],poster:'',pictures:[],
    fields:{serviceMode:'range',days:[],...ctx.projectDefaults}};
}
function projectOption(key,value) {
  if(!editableOptionKeys.includes(key)) return field(optionLabels[key],input(key,ctx.projectDefaults[key][0],'text','readonly class="fixed-option"'),true);
  if(!value?.length) value=ctx.projectDefaults[key];
  const all=[...new Set([...ctx.options[key],...value])].map(v=>[v,v]);
  if(key!=='support') return field(optionLabels[key],select(key,all,value[0],'请选择'),true);
  return '<fieldset class="project-support wide"><legend>志愿者保障 <span class="required">*</span></legend>'+
    '<details><summary><span id="support-summary">'+e(value.join('、'))+'</span><small>可多选</small></summary>'+
    '<div class="support-options">'+all.map(([item])=>'<label><input type="checkbox" name="support" value="'+e(item)+'"'+
      checked(value.includes(item))+'>'+e(item)+'</label>').join('')+'</div></details></fieldset>';
}
function regionSelect(region,{isProjectRegion,projectRegions}) {
  const legacy=region&&!isProjectRegion(region);
  const [province,city]=legacy?['original',region]:(region||ctx.projectDefaults.region).split('-');
  const provinces=Object.keys(projectRegions).map(name=>[name,name]);
  if(legacy) provinces.push(['original','沿用原区域']);
  const cities=legacy?[region]:projectRegions[province];
  return '<fieldset class="region-fields"><legend>区域 <span class="required">*</span></legend><div>'+
    select('province',provinces,province,'','aria-label="省级行政区"')+
    select('city',cities.map(name=>[name,name]),city,cities.length>1?'请选择地级行政区':'','aria-label="地级行政区"')+'</div></fieldset>';
}
function jobHtml(job={}) {
  return '<div class="job"><div class="toolbar"><strong class="job-number">岗位</strong><div class="actions">'+btn('上移','job-up','small')+
    btn('下移','job-down','small')+btn('移除','job-remove','small danger')+'</div></div><div class="form-grid">'+
    field('岗位名称',input('jobName',job.name,'text','maxlength="120"'),true)+
    field('岗位人数',input('headcount',job.headcount,'number','min="1" max="100000" step="1"'),true)+
    field('最小年龄',input('ageMin',job.age_min,'number','min="0" max="120" step="1"'),true)+
    field('最大年龄',input('ageMax',job.age_max,'number','min="0" max="120" step="1"'),true)+
    field('岗位描述',textarea('jobDescription',job.description,'maxlength="1000"'),true,'','wide')+'</div></div>';
}
function dayHtml(d={}) {
  return '<div class="day-row">'+field('日期',input('dayDate',d.date,'date'),true)+field('开始',input('dayStart',d.start,'time'),true)+
    field('结束',input('dayEnd',d.end,'time'),true)+btn('移除','day-remove','small danger')+'</div>';
}
async function projectForm(id) {
  const regionsUrl=document.querySelector('#project-regions')?.href||'./regions.mjs';
  const [project,regions]=await Promise.all([id?get('projects/'+id):null,import(regionsUrl),loadContext()]);
  const p=project??defaultProject(), f=p.fields;
  if(id&&!isAdmin&&!editable(p.status)) throw new Error('该项目当前不可编辑');
  const service=field('服务时间',select('serviceMode',[['range','时间范围'],['dates','多选日期']],f.serviceMode,''),true)+
    '<div class="wide form-grid" id="range-fields">'+field('服务开始',input('rangeStart',f.rangeStart,'datetime-local'),true)+
    field('服务截止',input('rangeEnd',f.rangeEnd,'datetime-local'),true)+'</div>'+
    '<div class="wide" id="date-fields"><div id="days">'+f.days.map(dayHtml).join('')+'</div>'+btn('添加服务日期','day-add','small')+'</div>'+
    '<p class="calendar-help wide">服务日期最多 31 天。表单中的日期时间均使用北京时间。</p>';
  const basic=field('活动名称',input('name',p.name,'text','required maxlength="150"'),true,'','wide')+
    projectOption('audience',f.audience)+projectOption('category',f.category)+projectOption('checkRule',f.checkRule)+
    regionSelect(f.region,regions)+field('地点',input('location',f.location||ctx.projectDefaults.location,'text','list="addresses" maxlength="250"'),true,'','project-location')+
    '<datalist id="addresses">'+ctx.addresses.map(a=>selectOption(a.location,a.region,false)).join('')+'</datalist>'+
    field('活动描述',textarea('description',f.description,'maxlength="500"'),true,'活动描述为 50 至 500 字。','wide');
  const dates=service+field('报名开始',input('registrationStart',f.registrationStart,'datetime-local'))+
    field('报名截止',input('registrationEnd',f.registrationEnd,'datetime-local'));
  const recruitment=projectOption('recruitment',f.recruitment)+
    field('是否需要观看培训视频',select('training',[['no','否'],['yes','是']],f.training?'yes':'no',''))+
    projectOption('support',f.support);
  const attachments=field('活动海报','<input type="file" name="posterFile" accept="image/png,image/jpeg">',false,'300×300 像素，最大 3 MB。')+
    field('活动图片','<input type="file" name="pictureFiles" accept="image/png,image/jpeg" multiple>',false,'最多 12 张，每张不超过 3 MB。')+
    '<div id="project-gallery" class="wide">'+projectGallery(p,true)+'</div>';
  const stateChoices=p.status==='archived'?projectStates:approvalStates;
  const adminFields=isAdmin?panel('项目归属与审批','<div class="form-grid">'+field('所属部门',select('department_id',depItems(),p.department_id,''),true)+
    field('审批状态',select('status',Object.entries(stateChoices),p.status,''),true)+
    field('志愿北京项目编号',input('beijingCode',f.beijingCode,'text','maxlength="120"'))+
    field('审批意见',textarea('note','','maxlength="2000"'),false,'审批意见可以留空','wide')+'</div>'):'';
  render(content,pagehead(id?'编辑项目':'新增志愿服务项目',id?p.number+' · '+p.name:'',link('返回项目列表',base+'/projects'))+
    '<form id="project-form" class="project-form" aria-describedby="project-form-guide"><div class="stack">'+
    '<p class="project-form-guide" id="project-form-guide"><strong>带 * 的字段在提交时必填。保存草稿只需填写活动名称。</strong></p>'+adminFields+
    panel('基本信息','<div class="form-grid">'+basic+'</div>')+
    panel('服务与报名时间','<div class="form-grid">'+dates+'</div>')+
    panel('招募与志愿者保障','<div class="form-grid">'+recruitment+'</div>')+
    panel('岗位信息','<div id="jobs">'+p.positions.map(jobHtml).join('')+'</div>',btn('添加岗位','job-add','small'))+
    panel('活动海报与图片','<div class="form-grid">'+attachments+'</div>')+
    '<p id="project-error" class="error" role="alert" hidden></p></div><div class="actions form-actions">'+
    (isAdmin?'<button class="btn primary" value="save">保存项目</button>':
      '<button class="btn" value="draft">保存草稿或修改</button><button class="btn" value="prefill">保存并预填时长</button>'+
      '<button class="btn primary" value="submit">提交审核</button>')+'</div></form>');
  const form=document.querySelector('#project-form'), jobs=form.querySelector('#jobs'), days=form.querySelector('#days');
  const renumber=()=>[...jobs.children].forEach((node,i)=>{node.querySelector('.job-number').textContent='岗位 '+(i+1);});
  renumber();
  function serviceMode() {
    const pre=form.elements.serviceMode.value==='range';
    form.querySelector('#range-fields').hidden=!pre;
    form.querySelector('#range-fields').classList.toggle('form-grid',pre);
    form.querySelector('#date-fields').hidden=pre;
  }
  serviceMode();
  form.elements.serviceMode.addEventListener('change',serviceMode);
  form.elements.province.addEventListener('change',()=>{
    const province=form.elements.province.value;
    const cities=province==='original'?[f.region]:regions.projectRegions[province];
    form.elements.city.innerHTML=(cities.length>1?'<option value="">请选择地级行政区</option>':'')+
      options(cities.map(name=>[name,name]),cities.length===1?cities[0]:'');
    form.elements.city.dispatchEvent(new Event('change',{bubbles:true}));
  });
  form.querySelector('.project-support').addEventListener('change',()=>{
    const choices=new FormData(form).getAll('support');
    form.querySelector('#support-summary').textContent=choices.join('、')||'请选择志愿者保障';
  });
  let pendingUploads=0;
  async function upload(files,kind) {
    pendingUploads++;
    try {
      if(kind==='picture'&&files.length+p.pictures.length>12) throw new Error('最多上传 12 张活动图片');
      for(const file of files) {
        const saved=await api(url('media',{kind}),{method:'POST',raw:file,headers:{'X-Filename':encodeURIComponent(file.name)}});
        if(kind==='poster') p.poster=saved.id;else p.pictures.push(saved.id);
        form.querySelector('#project-gallery').innerHTML=projectGallery(p,true);
      }
      notify('图片已上传');
    } catch(error) {notify(error.message,false);}
    finally {pendingUploads--;}
  }
  form.elements.posterFile.addEventListener('change',event=>upload([...event.target.files],'poster'));
  form.elements.pictureFiles.addEventListener('change',event=>upload([...event.target.files],'picture'));
  mountActions({
    'job-add':()=>{if(jobs.children.length>=10) throw new Error('每个活动最多 10 个岗位');jobs.insertAdjacentHTML('beforeend',jobHtml());renumber();},
    'job-remove':button=>{button.closest('.job').remove();renumber();},
    'job-up':button=>{const job=button.closest('.job');if(job.previousElementSibling) jobs.insertBefore(job,job.previousElementSibling);renumber();},
    'job-down':button=>{const job=button.closest('.job');if(job.nextElementSibling) jobs.insertBefore(job.nextElementSibling,job);renumber();},
    'day-add':()=>{if(days.children.length>=31) throw new Error('最多选择 31 个服务日期');days.insertAdjacentHTML('beforeend',dayHtml());},
    'day-remove':button=>button.closest('.day-row').remove(),
    'drop-media':(kind,id)=>{if(kind==='poster') p.poster='';else p.pictures=p.pictures.filter(k=>k!==id);form.querySelector('#project-gallery').innerHTML=projectGallery(p,true);}
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(pendingUploads) {notify('图片正在上传，请稍候',false);return;}
    const inputs=data(form), destination=event.submitter?.value;
    const named=(area,k)=>area.querySelector('[name="'+k+'"]').value;
    const fields=Object.fromEntries(['location','serviceMode','rangeStart','rangeEnd','registrationStart','registrationEnd',
      'description','beijingCode'].map(k=>[k,inputs[k]??f[k]??'']));
    fields.region=inputs.province==='original'?f.region:inputs.city?inputs.province+'-'+inputs.city:'';
    fields.audience=inputs.audience?[inputs.audience]:[];
    fields.recruitment=inputs.recruitment?[inputs.recruitment]:[];
    fields.support=new FormData(form).getAll('support');
    fields.training=inputs.training==='yes';
    fields.days=[...days.children].map(day=>({date:named(day,'dayDate'),start:named(day,'dayStart'),end:named(day,'dayEnd')}));
    const payload={name:inputs.name,department_id:Number(inputs.department_id||p.department_id),status:inputs.status,
      version:p.version,submit:destination==='submit',note:inputs.note,fields,poster:p.poster,pictures:p.pictures,
      positions:[...jobs.children].map(j=>({name:named(j,'jobName'),headcount:named(j,'headcount'),description:named(j,'jobDescription'),
        age_min:named(j,'ageMin'),age_max:named(j,'ageMax')}))};
    const submitButtons=form.querySelectorAll('.form-actions button');
    if([...submitButtons].some(button=>button.disabled)) return;
    submitButtons.forEach(b=>b.disabled=true);
    const target=form.querySelector('#project-error');
    errorAt(target,'');
    try {
      let prefillForSubmission=false;
      if(destination==='submit') {
        const choice=await chooseProjectSubmission(p.prefillCount);
        if(choice!=='direct'&&choice!=='prefill') return;
        prefillForSubmission=choice==='prefill';
        payload.submit=!prefillForSubmission;
        if(prefillForSubmission) payload.prepareSubmission=true;
      }
      if(id&&isAdmin&&(p.status!==inputs.status||p.department_id!==Number(inputs.department_id))&&
        !await ask({title:'确认保存项目',body:'<p>'+e(p.department_id!==Number(inputs.department_id)?
          '变更所属部门会同时转移项目的有效时长记录。':'此次保存将变更项目状态。')+'</p>'})) return;
      const saved=await post(id?'projects/'+id:'projects',payload,id?'PUT':'POST');
      location.assign(prefillForSubmission?projectPrefillForSubmission(saved.id):
        base+'/projects/'+saved.id+(destination==='prefill'?'/prefill':''));
    } catch(error) {
      errorAt(target,error.message);target.scrollIntoView({block:'nearest'});
    } finally {submitButtons.forEach(b=>b.disabled=false);}
  });
}
function projectLookup(id,archived=false) {
  return id?get('projects/choices',{search:'1',lookup:id,archived:archived?'1':''}).then(result=>result.items[0]):null;
}
function projectLabel(project) {
  return project?(project.number?project.number+' · ':'')+project.name:'';
}
function projectPicker(name,project,{placeholder='搜索并选择项目',archived=false}={}) {
  const label=projectLabel(project);
  return '<div class="project-picker" data-placeholder="'+e(placeholder)+'"'+(archived?' data-archived':'')+'>'+
    input(name,project?.id,'hidden')+'<button type="button" class="btn project-trigger" data-project-open aria-haspopup="dialog" title="'+e(label)+'">'+
    icon('search')+'<span>'+e(label||placeholder)+'</span></button></div>';
}
function projectPickerField(label,name,project,{required=false,hint='',...config}={}) {
  const id='picker-label-'+name;
  return '<div class="field"><span id="'+id+'">'+e(label)+(required?' <span class="required">*</span>':'')+'</span>'+
    projectPicker(name,project,config).replace('aria-haspopup="dialog"','aria-haspopup="dialog" aria-describedby="'+id+'"')+
    (hint?'<small>'+e(hint)+'</small>':'')+'</div>';
}
function setProject(picker,project,reference='',notifyChange=true) {
  const label=projectLabel(project)||reference, control=picker.querySelector('input');
  control.value=project?.id??'';
  picker.dataset.reference=reference;
  const button=picker.querySelector('button');
  button.title=label;
  button.querySelector('span').textContent=label||picker.dataset.placeholder;
  if(notifyChange) control.dispatchEvent(new Event('change',{bubbles:true}));
}
function openProjectPicker(picker) {
  render(dialog,'<div class="dialog-body project-search"><div class="panel-head"><h2 id="dialog-title">选择志愿服务项目</h2>'+
    '<button type="button" class="btn small" data-dismiss>关闭</button></div>'+
    '<form role="search" class="project-search-form">'+input('projectSearch','','search','placeholder="输入项目名称、编号或部门" aria-label="搜索项目" maxlength="150" autofocus')+
    '<button class="btn primary" type="submit">搜索</button></form>'+
    '<p class="project-search-status muted" role="status"></p><div class="project-results"></div>'+
    '<div class="project-search-footer"><button type="button" class="btn small" data-clear>清除选择</button>'+
    '<div class="actions"><button type="button" class="btn small" data-prev>上一页</button>'+
    '<button type="button" class="btn small" data-next>下一页</button></div></div></div>');
  const search=dialog.querySelector('input'), results=dialog.querySelector('.project-results');
  const status=dialog.querySelector('[role=status]'), previous=dialog.querySelector('[data-prev]'), next=dialog.querySelector('[data-next]');
  let task,timer,items=[],page=1;
  const searchPage=async (requested=1,focusResult=false)=>{
    task?.abort();
    const request=new AbortController();
    task=request;
    previous.disabled=next.disabled=true;
    status.textContent='正在查找项目…';
    results.replaceChildren();
    try {
      const result=await api(url('projects/choices',{search:'1',archived:picker.hasAttribute('data-archived')?'1':'',
        q:search.value.trim(),page:requested,size:15}),{signal:request.signal});
      if(request.signal.aborted) return;
      items=result.items;
      page=result.page;
      status.textContent=result.total?'共 '+formatNumber(result.total)+' 个项目 · 第 '+page+' / '+result.pages+' 页':
        search.value.trim()?'没有匹配项目，请试试项目编号或较短的名称。':'暂无可选项目。';
      results.innerHTML=items.map((row,index)=>'<button type="button" class="project-result" data-result="'+index+'">'+
        '<strong>'+e(row.name)+'</strong><span>'+e([row.number,row.department,dateSpan(row)].filter(Boolean).join(' · '))+'</span></button>').join('');
      previous.disabled=page<=1;
      next.disabled=page>=result.pages;
      if(focusResult) (results.querySelector('button')??search).focus();
    } catch(error) {
      if(!request.signal.aborted) status.textContent=error.message;
    }
  };
  dialog.querySelector('form').addEventListener('submit',event=>{event.preventDefault();clearTimeout(timer);searchPage(1,true);});
  search.addEventListener('input',event=>{
    if(event.isComposing) return;
    clearTimeout(timer);task?.abort();previous.disabled=next.disabled=true;results.replaceChildren();
    timer=setTimeout(searchPage,180);
  });
  search.addEventListener('compositionend',()=>{clearTimeout(timer);timer=setTimeout(searchPage,180);});
  results.addEventListener('click',event=>{
    const match=event.target.closest('[data-result]');
    if(!match) return;
    setProject(picker,items[Number(match.dataset.result)]);
    dialog.close();
  });
  dialog.querySelector('[data-dismiss]').onclick=()=>dialog.close();
  dialog.querySelector('[data-clear]').onclick=()=>{setProject(picker,null);dialog.close();};
  previous.onclick=()=>searchPage(page-1,true);
  next.onclick=()=>searchPage(page+1,true);
  dialog.addEventListener('close',()=>{clearTimeout(timer);task?.abort();},{once:true});
  dialog.showModal();
  searchPage();
}
app.addEventListener('click',event=>{
  const trigger=event.target.closest('[data-project-open]');
  if(trigger&&!dialog.open) openProjectPicker(trigger.closest('.project-picker'));
});
const projectFilter=project=>projectPickerField('项目','project',project,{placeholder:'全部项目',archived:true});
async function hoursList({reviewing=false}={}) {
  const resource='hours', status=q.status||(reviewing?'pending':'');
  const [result,project]=await Promise.all([get('hours',{...q,status}),projectLookup(q.project,true),isAdmin&&loadContext()]);
  const toolbar=isAdmin?(status==='pending'||!reviewing?btn('批量通过','batch|approved')+btn('批量退回','batch|returned'):''):
    btn('批量提交','batch|pending');
  const columns=[
    {label:'活动名称',key:'project_name',render:r=>'<a href="'+base+'/projects/'+r.project_id+'">'+e(r.project_name)+'</a>'},
    ...(isAdmin?[{label:'部门',key:'department',render:r=>e(r.short)}]:[]),
    {label:'活动日期',key:'activity_date'},{label:'志愿者姓名',key:'volunteer_name',render:r=>e(r.volunteer_name)+(r.name_mismatch?' <span class="status warn">姓名待核对</span>':'')},
    {label:'志愿者编号',key:'volunteer_number'},{label:'时长（小时）',key:'hours'},
    {label:'状态',key:'status',render:r=>badge(r.status,hourStates)},{label:'提交人',key:'submitter'},
    {label:'提交时间',key:'submitted_at',render:r=>time(r.submitted_at)}
  ];
  render(content,pagehead(reviewing?'时长审核':isAdmin?'时长管理':'部门时长','',
    (!reviewing?link(icon('plus')+'新增时长',base+'/hours/new','primary'):'')+
    link('导出 Excel',url('export/hours',{...q,status})))+
    '<section class="panel">'+reviewTabs(reviewing,status)+filters([search('搜索','q','姓名、编号或项目名称'),departmentFilter(),
      projectFilter(project),search('志愿者编号（精确）','number'),
      dateField('活动日期起','from'),dateField('活动日期止','to'),
      !reviewing?field('时长状态',select('status',Object.entries(hourStates),status,'全部状态')):''],location.pathname,reviewing?{status}:{})+
    table(result,columns,{selectable:!!toolbar,extra:toolbar,actions:r=>activeActions(resource,r,reviewing)})+'</section>');
  const selected=selection();
  mountActions({batch:status=>reviewBatch(resource,status,selected()),review:(status,id,v)=>reviewBatch(resource,status,[{id,version:v}]),
    remove:(id,v)=>removeRecord(resource,id,v)});
}
function hourEditButtons(item) {
  return (isAdmin||editable(item.status)?link('编辑',base+'/hours/'+item.id+'/edit','primary'):'')+
    (item.status==='pending'&&isAdmin?btn('通过','review|approved')+btn('退回','review|returned'):'')+
    (!isAdmin&&editable(item.status)?btn('提交审核','review|pending','primary'):'')+
    (isAdmin?btn('删除','remove','danger'):'');
}
async function hourDetail(id) {
  const h=await get('hours/'+id);
  const ds=[['所属项目',h.number+' · '+h.project_name],['所属部门',h.department],['活动日期',h.activity_date],
    ['志愿者姓名',h.volunteer_name],['志愿者编号',h.volunteer_number],['志愿服务时长（小时）',h.hours],
    ['提交人',h.submitter],['提交时间',local(h.submitted_at)]];
  if(h.name_mismatch) ds.push(['档案登记姓名',h.canonical_name+'（请核查）']);
  render(content,pagehead('时长记录',h.project_name+' · '+hourStates[h.status],hourEditButtons(h)+link('返回时长列表',base+'/hours'))+
    '<div class="stack">'+panel('服务明细','<dl class="preview-list">'+ds.map(([k,v])=>'<dt>'+e(k)+'</dt><dd>'+e(v??'—')+'</dd>').join('')+'</dl>')+
    panel('时长审核记录',historyTable(h.history,hourStates))+'</div>');
  mountActions({review:status=>reviewBatch('hours',status,[{id,version:h.version}]),remove:()=>removeRecord('hours',id,h.version)});
}
async function hourEdit(id) {
  const h=await get('hours/'+id);
  if(!isAdmin&&!editable(h.status)) throw new Error('该时长记录当前不可编辑');
  render(content,pagehead('编辑时长记录',h.project_name+' · '+hourStates[h.status],link('返回详情',base+'/hours/'+id))+
    '<form id="hour-edit" class="stack">'+panel('服务明细','<div class="form-grid">'+
      projectPickerField('所属项目','project_id',{id:h.project_id,number:h.number,name:h.project_name},
        {required:true,hint:isAdmin?'更新项目将同步更新记录的所属部门。':''})+
      field('活动日期',input('activity_date',h.activity_date,'date','required'),true)+
      field('志愿者姓名',input('volunteer_name',h.volunteer_name,'text','required maxlength="100"'),true)+
      field('志愿者编号',input('volunteer_number',h.volunteer_number,'text','maxlength="80" autocomplete="off"'),false,'选填。填写后可按编号汇总个人时长。')+
      field('本次活动志愿服务时长（小时）',input('hours',h.hours,'number','required min="0" max="24" step="0.01"'),true)+
      (isAdmin?field('状态',select('status',Object.entries(hourStates),h.status,'','required'),true)+
        field('审批意见',textarea('note','','maxlength="2000"'),false,'审批意见可以留空','wide'):'')+'</div>')+
    '<p class="error" role="alert" hidden></p><div class="actions form-actions">'+
    (isAdmin?'<button class="btn primary" value="save">保存时长</button>':
      '<button class="btn" value="draft">保存修改</button><button class="btn primary" value="submit">提交审核</button>')+'</div></form>');
  const form=document.querySelector('#hour-edit');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const values=data(form);values.version=h.version;values.submit=event.submitter?.value==='submit';
    if(!values.project_id) return errorAt(form.querySelector('.error'),'请选择所属项目');
    if((values.submit||isAdmin&&(values.status!==h.status||h.status==='approved'))&&!await ask({title:'确认保存时长',
      body:'<p>'+e(values.submit?'该记录将提交审核。':'此次修改会记录操作历史并更新正式统计。')+'</p>'})) return;
    const button=event.submitter;if(button) button.disabled=true;
    try {await post('hours/'+id,values,'PUT');location.assign(base+'/hours/'+id);}
    catch(error){errorAt(form.querySelector('.error'),error.message);}
    finally {if(button) button.disabled=false;}
  });
}
const hourInputs=['project_id','activity_date','volunteer_name','volunteer_number','hours'];
function hourRow(project,day='') {
  return '<tr><td data-label="所属项目">'+projectPicker('project_id',project)+
    '</td><td data-label="活动日期">'+input('activity_date',day,'date','aria-label="活动日期"')+
    '</td><td data-label="志愿者姓名">'+input('volunteer_name','','text','aria-label="志愿者姓名" maxlength="100"')+
    '</td><td data-label="志愿者编号（选填）">'+input('volunteer_number','','text','aria-label="志愿者编号" maxlength="80" autocomplete="off"')+
    '</td><td data-label="时长（小时）">'+input('hours','','number','aria-label="时长（小时）" min="0" max="24" step="0.01"')+'</td><td>'+
    btn('移除','row-remove','small danger')+'</td></tr>';
}
async function hourCreate() {
  const project=await projectLookup(q.project);
  render(content,pagehead('志愿服务时长录入','填写服务记录，预览校验通过后提交。',link('返回时长列表',base+'/hours'))+
    '<div class="stack">'+panel('网页批量录入',
      '<div class="hour-batch-controls">'+projectPickerField('统一选择项目','chooseProject',project)+
      field('统一活动日期',input('chooseDate','','date','id="choose-date"'))+btn('应用至所有行','fill')+
      '<p class="muted">可按名称或编号搜索已审核通过的项目。新添行沿用上方选择，已有行可单独修改。</p></div>'+
      '<div class="table-wrap hour-entry-table"><table><colgroup><col class="hour-project-col"><col class="hour-date-col"><col><col><col class="hour-value-col"><col class="hour-action-col"></colgroup>'+
      '<thead><tr>'+['所属项目','活动日期','志愿者姓名','志愿者编号（选填）','时长（小时）','操作'].map(x=>'<th scope="col">'+x+'</th>').join('')+
      '</tr></thead><tbody id="hour-rows">'+Array.from({length:3},()=>hourRow(project)).join('')+'</tbody></table></div><div class="hour-entry-footer">'+
      '<p class="muted">支持从 Excel 复制多行数据后粘贴。</p><div class="actions">'+btn(icon('plus')+'添加一行','row-add')+
      btn('检查并预览','preview','primary')+'</div></div>')+
    panel('Excel 批量上传','<div class="hour-upload">'+field('选择已填写的工作簿','<input id="hour-file" type="file" accept=".xlsx">',false)+
      '<p class="muted">读取首个工作表，每批最多 2,000 行。志愿者编号选填，填写时请使用文本格式。</p></div>',
      link('下载标准模板',url('export/template'),'small'))+'<div id="import-preview"></div></div>');
  const tbody=document.querySelector('#hour-rows'),file=document.querySelector('#hour-file'),preview=document.querySelector('#import-preview');
  const master=document.querySelector('[name=chooseProject]').closest('.project-picker'), chooseDate=document.querySelector('#choose-date');
  const masterValue=()=>master.querySelector('input').value?{id:master.querySelector('input').value,name:master.querySelector('button').title}:null;
  const collect=()=>[...tbody.rows].map((tr,index)=>({
    ...Object.fromEntries(hourInputs.map(k=>[k,tr.querySelector('[name="'+k+'"]').value])),
    project:tr.querySelector('.project-picker').dataset.reference,line:index+1
  })).filter(r=>r.volunteer_name.trim()||r.volunteer_number.trim()||r.hours);
  const append=()=>tbody.insertAdjacentHTML('beforeend',hourRow(masterValue(),chooseDate.value));
  let batch=null,revision=0,writing=false;
  function display() {
    const {results,approvedRows,errors,page,method}=batch;
    const size=30,pages=Math.ceil(results.length/size);
    const rows=results.slice((page-1)*size,page*size).map(r=>[e(r.line),e(r.value?.project_name||'—'),e(r.value?.activity_date||'—'),e(r.value?.volunteer_name||'—'),
      e(r.value?.volunteer_number||'—'),e(r.value?.hours??'—'),e(r.error||r.warning||'通过')]);
    const statusOptions=[['pending','提交审核'],['draft','保存草稿'],...(isAdmin?[['approved','直接审核通过']]:[])];
    render(preview,panel('导入预览','<p class="hour-preview-summary '+(errors?'error':'success')+'">共 '+formatNumber(results.length)+' 行，有效 '+formatNumber(approvedRows.length)+' 行，错误 '+formatNumber(errors)+' 行。'+
      (errors?'请修正后重新预览。错误行已排在前面。':'请核对项目、日期、志愿者编号及小时数。')+'</p>'+
      simpleTable(['行','项目','活动日期','志愿者姓名','志愿者编号','小时','校验结果'],rows)+
      (pages>1?'<div class="pager"><span>第 '+page+' / '+pages+' 页</span>'+
        (page>1?btn('上一页','preview-page|'+(page-1),'small'):'')+(page<pages?btn('下一页','preview-page|'+(page+1),'small'):'')+'</div>':'')+
      (!errors&&rows.length?'<div class="hour-preview-actions"><div><strong>写入 '+formatNumber(approvedRows.length)+' 条记录</strong>'+
        '<p class="muted">请选择写入后进入的审批状态。</p></div><div class="hour-save-controls">'+
        field('保存方式',select('method',statusOptions,method,'','id="hour-status"'))+btn('确认写入','save','primary')+'</div></div>':'')));
  }
  function clearPreview(){revision++;batch=null;preview.replaceChildren();}
  async function check(load) {
    clearPreview();
    const current=revision;
    preview.innerHTML='<p class="empty" role="status">正在校验时长记录…</p>';
    try {
      const results=await load();
      if(current!==revision) return;
      const errors=results.filter(r=>r.error), valid=results.filter(r=>r.value);
      batch={results:[...errors,...valid],approvedRows:valid.map(r=>r.value),errors:errors.length,page:1,method:'pending'};
      display();
      preview.scrollIntoView({block:'start'});
    } catch(error) {
      if(current!==revision) return;
      preview.innerHTML='<p class="error" role="alert">'+e(error.message)+'</p>';
    }
  }
  preview.addEventListener('change',event=>{if(batch&&event.target.id==='hour-status') batch.method=event.target.value;});
  tbody.addEventListener('input',clearPreview);
  tbody.addEventListener('change',clearPreview);
  tbody.addEventListener('paste',event=>{
    const text=event.clipboardData.getData('text/plain');
    const isProject=event.target.closest('.project-trigger');
    const inputName=isProject?'project_id':event.target.name;
    if(!/[\t\n]/.test(text)||!hourInputs.includes(inputName)) return;
    event.preventDefault();
    const lines=text.replace(/\r/g,'').split('\n').filter(Boolean).slice(0,2000);
    const firstRow=event.target.closest('tr').sectionRowIndex, startColumn=hourInputs.indexOf(inputName);
    for(let i=0;i<lines.length&&firstRow+i<2000;i++) {
      if(!tbody.rows[firstRow+i]) append();
      lines[i].split('\t').slice(0,5-startColumn).forEach((value,column)=>{
        const key=hourInputs[startColumn+column], control=tbody.rows[firstRow+i].querySelector('[name="'+key+'"]');
        let v=value.trim();
        if(key==='project_id') return setProject(control.closest('.project-picker'),null,v,false);
        if(key==='activity_date') v=v.replace(/[./]/g,'-').replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/,(m,y,mo,d)=>y+'-'+mo.padStart(2,'0')+'-'+d.padStart(2,'0'));
        control.value=v;
      });
    }
    clearPreview();
  });
  file.addEventListener('change',async()=>{
    if(!file.files.length) return;
    const uploaded=file.files[0];
    file.disabled=true;
    try {await check(()=>api(url('hours/import'),{method:'POST',raw:uploaded}));}
    finally {file.disabled=false;file.value='';}
  });
  mountActions({
    'row-add':()=>{if(tbody.rows.length>=2000) throw new Error('每批最多 2000 行');append();},
    'row-remove':button=>{button.closest('tr').remove();clearPreview();},
    fill:()=>{
      const selected=masterValue(), day=chooseDate.value;
      if(!selected&&!day) throw new Error('请先选择要统一应用的项目或活动日期');
      for(const row of tbody.rows) {
        if(selected) setProject(row.querySelector('.project-picker'),selected,'',false);
        if(day) row.querySelector('[name=activity_date]').value=day;
      }
      clearPreview();
    },
    preview:()=>check(()=>post('hours/preview',{rows:collect()})),
    'preview-page':page=>{if(batch) {batch.page=Number(page);display();preview.querySelector('h2')?.scrollIntoView({block:'start'});}},
    save:async()=>{
      if(writing||!batch?.approvedRows.length||batch.errors) return;
      const checked=batch, {method:status,approvedRows}=checked;
      if(!await ask({title:'确认写入时长',body:'<p>共 '+approvedRows.length+' 条，保存方式为「'+e(hourStates[status])+'」。</p>'})) return;
      if(checked!==batch) return;
      writing=true;
      try {
        const result=await post('hours',{rows:approvedRows,status});
        sessionStorage.setItem('platform-message','已写入 '+result.ids.length+' 条服务时长');
        location.assign(base+'/hours');
      } finally {writing=false;}
    }
  });
}
const departmentMetrics=[['hours','志愿时长（小时）'],['projectCount','项目数'],['visits','参与人次'],['people','有编号去重人数']];
function departmentChart(rows,view,metric) {
  if(view==='table') return simpleTable(['部门','项目数','参与人次','有编号去重人数','时长（小时）'],
    rows.map(d=>[e(d.label),d.projectCount,d.visits,d.people,formatNumber(d.hours)]),'暂无部门统计');
  if(!rows.length) return '<div class="empty">暂无部门统计</div>';
  if(view==='bars') return bars(rows,metric,metric==='hours'?' 小时':'');
  const max=Math.max(...rows.map(d=>d[metric]))||1;
  return '<div class="department-chart-scroll" role="region" aria-label="部门柱状图" tabindex="0"><ul class="department-columns">'+
    rows.map(d=>{
      const amount=formatNumber(d[metric]), label=d.short||d.label;
      return '<li title="'+e(d.label)+'"><strong>'+amount+'</strong><progress value="'+d[metric]+'" max="'+max+
        '" aria-label="'+e(d.label)+'"></progress><span>'+e(label)+'</span></li>';
    }).join('')+'</ul></div>';
}
function projectStatsPager(page) {
  if(page.pages<=1) return '';
  const jump=(label,n)=>link(label,withQuery(location.pathname,{...q,projectPage:n})+'#project-statistics','small');
  return '<div class="pager"><span>共 '+page.total+' 条 · 第 '+page.page+' / '+page.pages+' 页</span>'+
    (page.page>1?jump('上一页',page.page-1):'')+
    (page.page<page.pages?jump('下一页',page.page+1):'')+'</div>';
}
async function statsPage() {
  const [s,project]=await Promise.all([get('stats',{...q,paged:'1'}),projectLookup(q.project,true),isAdmin&&loadContext()]);
  const label=s.status==='pending'?'待审核记录':'已审核通过记录';
  const criteria=[departmentFilter(),projectFilter(project),
    dateField('活动日期起','from'),dateField('活动日期止','to'),field('年份',input('year',q.year,'number','min="2000" max="9999" placeholder="例如 2026"')),
    field('月份',select('month',Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),(i+1)+' 月']),q.month,'全部月份')),
    search('志愿者姓名','name'),search('志愿者编号（精确）','number'),
    ...(isAdmin?[field('统计口径',select('status',[['approved','审核通过'],['pending','待审核']],s.status,''))]:[])];
  const views=[['table','表格'],['columns','柱状图'],['bars','横向条形图']];
  const controls='<div class="department-options">'+select('departmentView',views,'table','','id="department-view" aria-label="显示方式"')+
    select('departmentMetric',departmentMetrics,'hours','','id="department-metric" aria-label="统计指标" hidden')+'</div>';
  const counts=[['项目数',s.projectCount],['参与人次',s.visits],['有编号去重人数',s.people],['服务总时长（小时）',s.hours]];
  render(content,pagehead('数据统计',label+'。人次按时长记录计，人数按志愿者编号去重。',link('导出统计 Excel',url('export/stats',q),'primary'))+
    '<div class="stack">'+panel('统计范围',filters(criteria))+'<div class="stats">'+counts.map(x=>metric(...x)).join('')+'</div>'+
    (s.unnumbered?'<p class="stats-note">当前统计包含 '+formatNumber(s.unnumbered)+' 人次未填编号的记录。</p>':'')+
    panel('部门统计','<div id="department-chart">'+departmentChart(s.department,'table','hours')+'</div>',controls)+
    '<div class="cols">'+panel('月度服务时长',bars(s.months,'hours',' 小时'))+panel('年度服务时长',bars(s.years,'hours',' 小时'))+'</div>'+
    '<div id="project-statistics">'+panel('项目参与统计',simpleTable(['活动名称','参与人次','有编号去重人数','时长（小时）'],s.project.items.map(p=>[
      '<a href="'+base+'/projects/'+p.id+'">'+e(p.label)+'</a>',p.visits,p.people,formatNumber(p.hours)]))+projectStatsPager(s.project))+'</div></div>');
  const view=content.querySelector('#department-view'), measure=content.querySelector('#department-metric');
  const chart=content.querySelector('#department-chart');
  function redraw() {
    measure.hidden=view.value==='table';
    render(chart,departmentChart(s.department,view.value,measure.value));
  }
  view.addEventListener('change',redraw);
  measure.addEventListener('change',redraw);
  if(location.hash==='#project-statistics') content.querySelector('#project-statistics').scrollIntoView();
}
async function progressPage() {
  const kind=q.kind==='hours'?'hours':'projects';
  const result=await get(kind,{...q,status:q.status||'pending'});
  const states=kind==='hours'?hourStates:projectStates;
  render(content,pagehead('审核进度','打开详情可查看审核意见与历次状态变更。')+
    '<section class="panel"><div class="actions subsection">'+link('项目申请',withQuery(location.pathname,{kind:'projects'}),kind==='projects'?'primary':'')+
    link('时长申请',withQuery(location.pathname,{kind:'hours'}),kind==='hours'?'primary':'')+'</div><br>'+
    filters([field('状态',select('status',Object.entries(states),q.status||'pending','')),search()],location.pathname,{kind})+
    table(result,[{label:'项目',key:kind==='hours'?'project_name':'name'},
      ...(kind==='hours'?[{label:'志愿者姓名',key:'volunteer_name'},{label:'活动日期',key:'activity_date'}]:[]),
      {label:'状态',key:'status',render:r=>badge(r.status,states)},{label:'提交人',key:'submitter'},
      {label:'提交时间',key:'submitted_at',render:r=>time(r.submitted_at)}],
      {actions:r=>link('查看审核意见',base+'/'+kind+'/'+r.id,'small')})+'</section>');
}
async function accountsPage() {
  const result=await get('accounts',q);
  const cols=[
    {label:'部门',key:'name'},
    {label:'组织类别',key:'group_name'},
    {label:'登录账号',key:'username'},
    {label:'显示名称',key:'display_name'},
    {label:'状态',key:'active',render:r=>r.user_id?badge(r.active?'approved':'archived',{approved:'启用',archived:'停用'}):'<span class="status">未创建</span>'},
    {label:'项目数',key:'projects',render:r=>'<a href="'+withQuery(base+'/projects',{department:r.id})+'">'+r.projects+'</a>'},
    {label:'时长记录数',key:'hours',render:r=>'<a href="'+withQuery(base+'/hours',{department:r.id})+'">'+r.hours+'</a>'}
  ];
  render(content,pagehead('部门管理','创建或重置部门账号后，可在弹窗查看并复制本次生成的临时密码。')+
    '<section class="panel">'+filters([search('名称或账号')])+table(result,cols,{
      actions:r=>btn(r.user_id?'管理账号':'创建账号','account|'+r.id,'small')})+'</section>');
  mountActions({account:async id=>{
    const account=result.items.find(r=>r.id===Number(id));
    render(dialog,'<form id="account-form" class="dialog-body"><h2 id="dialog-title">'+e(account.name)+'</h2>'+
      field('登录账号',input('username',account.username,'text','required maxlength="40"'),true)+
      field('显示名称',input('display_name',account.display_name||account.name,'text','required maxlength="80"'),true)+
      '<label class="switch"><input type="checkbox" name="active"'+checked(!account.user_id||account.active)+(account.id===9?' disabled':'')+'> 启用账号</label>'+
      (account.user_id&&account.id!==9?'<label class="switch"><input type="checkbox" name="reset"> 重置密码并结束已有会话</label>':'')+
      '<p class="error" role="alert" hidden></p><div class="actions">'+btn('取消','close')+'<button class="btn primary">保存账号</button></div></form>');
    dialog.showModal();
    const form=dialog.querySelector('form');
    form.querySelector('[data-act=close]').onclick=()=>dialog.close();
    form.onsubmit=async event=>{
      event.preventDefault();
      const button=event.submitter;button.disabled=true;
      try {
        const payload={...data(form),active:form.elements.active.checked,reset:!!form.elements.reset?.checked};
        const saved=await post('accounts/'+id,payload,'PUT');
        dialog.close();
        if(saved.temporary) showDialog('部门账号凭据','<p>临时密码仅在本次弹窗显示。部门负责人须修改密码后才能进入系统。关闭后可通过「管理账号」重置。</p>'+
          field('部门账号',input('username',saved.account.username,'text','readonly'))+
          field('临时密码',input('password',saved.temporary,'text','readonly')));
        else notify('账号已保存');
        await refresh();
      } catch(error){errorAt(form.querySelector('.error'),error.message);}
      finally {button.disabled=false;}
    };
  }});
}
async function volunteerList() {
  const [result,project]=await Promise.all([get('volunteers',q),projectLookup(q.project,true),loadContext()]);
  render(content,pagehead('志愿者管理','有编号的记录汇入档案，未填编号的记录逐条显示。时长统计以审核通过为准。',
    link('导出志愿者及活动明细',url('export/volunteers',q),'primary'))+
    '<section class="panel">'+filters([search('姓名或志愿者编号'),departmentFilter(),
      projectFilter(project),dateField('活动日期起','from'),dateField('活动日期止','to')])+
    table(result,[{label:'志愿者姓名',key:'name',render:r=>'<strong>'+e(r.name)+'</strong>'+
      (r.hourId?'<small class="volunteer-record-context">'+e(r.projectName)+' · '+e(r.activityDate)+'</small>':'')},
      {label:'志愿者编号',key:'number',render:r=>r.number?e(r.number):'<span class="status">未填编号</span>'},
      {label:'已审核项目',key:'projectCount'},{label:'已审核人次',key:'visits'},{label:'已审核时长（小时）',key:'hours'},
      {label:'记录状态',render:r=>r.hourId?badge(r.status,hourStates):
        r.mismatches.length?'<span class="status warn" title="'+e(r.mismatches.join('、'))+'">姓名待核对</span>':'编号档案'}],
      {actions:r=>r.hourId?link('查看时长',base+'/hours/'+r.hourId,'small'):
        link('个人档案',withQuery(base+'/volunteers/detail',{number:r.number}),'small')})+'</section>');
}
async function volunteerDetail() {
  const number=q.number;
  if(!number) throw new Error('请选择志愿者');
  const dto=await get('volunteers/'+encodeURIComponent(number),q),v=dto.person;
  render(content,pagehead(v.name+' · 个人服务档案',v.number,btn('核对档案姓名','fix')+
    link('导出活动明细',url('export/hours',{number,status:'approved'}))+link('志愿者管理',base+'/volunteers'))+
    '<div class="stats">'+metric('累计服务时长（小时）',v.hours)+metric('参与项目',v.projectCount)+metric('参与人次',v.visits)+'</div>'+
    (v.mismatches.length?'<p class="notice">服务记录中还有以下姓名，请核对：'+e(v.mismatches.join('、'))+'</p><br>':'')+
    panel('个人活动明细',filters([dateField('活动日期起','from'),dateField('活动日期止','to'),field('状态',select('status',Object.entries(hourStates),q.status,'全部状态'))],
      location.pathname,{number})+
    table(dto.records,[{label:'项目',key:'project_name'},{label:'部门',key:'department',render:r=>e(r.short)},{label:'日期',key:'activity_date'},
      {label:'记录姓名',key:'volunteer_name'},{label:'时长（小时）',key:'hours'},{label:'状态',key:'status',render:r=>badge(r.status,hourStates)}],
      {actions:r=>link('详情',base+'/hours/'+r.id,'small')})));
  mountActions({fix:async()=>{
    const result=await ask({title:'核对档案姓名',body:'<p>当前档案姓名为「'+e(v.name)+'」。历史时长保留每次录入时填写的姓名。</p>',
      prompt:'核对后的姓名',required:true,confirm:'保存姓名'});
    if(!result) return;
    await post('volunteers/'+encodeURIComponent(number),{name:result.note},'PUT');
    notify('档案已更新');
    await refresh();
  }});
}
async function settingsPage() {
  const cfg=await get('settings');
  const opts=editableOptionKeys.map(key=>field(optionLabels[key],textarea(key,cfg.options[key].join('\n')),false,'每行一项。'));
  render(content,pagehead('系统设置','维护项目选项、常用地点和工作台公告。')+
    '<form id="settings-form" class="stack">'+panel('志愿北京表单选项','<div class="form-grid">'+opts.join('')+'</div>')+
    panel('地址目录',field('区域与详细地址',textarea('addresses',cfg.addresses.map(x=>x.region+'｜'+x.location).join('\n')),false,'每行填写“区域｜详细地址”。'))+
    panel('使用设置','<div class="form-grid">'+field('志愿者编号字符白名单',input('volunteerPattern',cfg.volunteerPattern,'text','maxlength="150"'),false,
      '留空时支持字母、数字、下划线、点、斜杠和连字符。')+
      field('新登录会话有效时间（小时）',input('sessionHours',cfg.sessionHours,'number','min="1" max="24" step="1" required'),true)+
      field('工作台公告',textarea('announcement',cfg.announcement,'maxlength="1000"'),false,'在各部门工作台显示。','wide')+'</div>')+
    '<p class="error" role="alert" hidden></p><div class="actions"><button class="btn primary">保存设置</button></div></form>');
  const form=document.querySelector('#settings-form');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const values=data(form), lines=value=>value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const addresses=lines(values.addresses).map(row=>{const [region,...location]=row.split('｜');return {region,location:location.join('｜')};});
    const options=Object.fromEntries(editableOptionKeys.map(key=>[key,lines(values[key])]));
    const button=event.submitter;button.disabled=true;
    try {
      await post('settings',{addresses,options,volunteerPattern:values.volunteerPattern,sessionHours:values.sessionHours,announcement:values.announcement},'PUT');
      ctx=await get('context');errorAt(form.querySelector('.error'),'');notify('设置已保存');
    } catch(error) {errorAt(form.querySelector('.error'),error.message);}
    finally {button.disabled=false;}
  });
}
async function logsPage() {
  const result=await get('logs',q);
  render(content,pagehead('操作日志','记录账号变更、项目和时长变更、审核与数据导出。',
    link('导出日志 Excel',url('logs/export',q)))+
    '<section class="panel">'+filters([search('操作人、行为或编号'),field('对象类型',select('entity',Object.entries(entityLabels),q.entity,'全部类型')),
      dateField('操作日期起','from'),dateField('操作日期止','to')])+table(result,[
        {label:'编号',key:'id'},{label:'时间（北京时间）',key:'at',render:r=>time(r.at)},
        {label:'操作人',key:'actor_name'},{label:'操作',key:'action'},{label:'对象',key:'entity',render:r=>e(typeText(r.entity))},{label:'对象编号',key:'entity_id'}],
        {actions:r=>btn('查看变更','log|'+r.id,'small')})+'</section>');
  mountActions({log:async id=>{
    const item=await get('logs/'+id), pretty=value=>value?JSON.stringify(JSON.parse(value),null,2):'—';
    showDialog('操作详情 · '+item.id,'<p>'+e(local(item.at)+' · '+item.actor_name+' · '+item.action)+'</p>'+
      '<details open><summary>修改前</summary><pre>'+e(pretty(item.before_json))+'</pre></details>'+
      '<details open><summary>修改后</summary><pre>'+e(pretty(item.after_json))+'</pre></details>');
  }});
}
async function refresh() {
  actionsRoot?.abort();
  content.onchange=null;
  const [,module,id,action]=path.split('/');
  try {
    if(!module) return await dashboard();
    if(module==='projects') {
      if(id==='new'||id&&action==='edit') return await projectForm(id==='new'?null:id);
      if(!isAdmin&&id&&action==='prefill') return await projectPrefill(id);
      return id?await projectDetail(id):await projectList();
    }
    if(module==='hours') {
      if(id==='new') return await hourCreate();
      if(id&&action==='edit') return await hourEdit(id);
      return id?await hourDetail(id):await hoursList();
    }
    if(module==='review-projects'&&isAdmin) return await projectList({reviewing:true});
    if(module==='review-hours'&&isAdmin) return await hoursList({reviewing:true});
    if(module==='beijing'&&isAdmin) return id?await projectDetail(id,true):await projectList({beijing:true});
    if(module==='accounts'&&isAdmin) return await accountsPage();
    if(module==='volunteers'&&isAdmin) return id==='detail'?await volunteerDetail():await volunteerList();
    if(module==='logs'&&isAdmin) return await logsPage();
    if(module==='settings'&&isAdmin) return await settingsPage();
    if(module==='progress'&&!isAdmin) return await progressPage();
    if(module==='stats') return await statsPage();
    if(module==='profile') {render(content,pagehead('部门账号设置',user.department)+'<div class="account-form-panel">'+panel('修改部门密码',passwordForm())+'</div>');wirePassword();return;}
    throw new Error('页面不存在');
  } catch(error) {
    render(content,pagehead('页面暂时无法打开')+'<p class="error" role="alert">'+e(error.message)+'</p>');
  }
}
async function start() {
  document.title=title;
  const locationPath=segment();
  const loginPage=locationPath==='/login'||locationPath==='/';
  const boot=document.querySelector('#platform-boot');
  if(boot) {
    const initial=JSON.parse(boot.content.textContent);
    user=initial.user;
    ctx=initial.context;
    boot.remove();
  } else {
    try {user=await api('/api/me');} catch(error) {
      if(!loginPage) throw error;
    }
  }
  if(!user) {
    if(!loginPage) {location.replace('/login');return;}
    showLogin();
    if(sessionStorage.getItem('password-changed')) {
      sessionStorage.removeItem('password-changed');notify('密码已更新，请使用新密码登录');
    }
    return;
  }
  if(locationPath==='/account') {showAccount();return;}
  if(user.must_change) {location.replace('/account');return;}
  const defaultView=user.admin?'/choose':'/business';
  if(locationPath==='/'||locationPath==='/login') {location.replace(defaultView);return;}
  if(locationPath==='/choose') {showChoose();return;}
  isAdmin=locationPath==='/admin'||locationPath.startsWith('/admin/');
  mode=isAdmin?'admin':'business';base='/'+mode;path=locationPath.slice(base.length);
  q=Object.fromEntries(new URLSearchParams(location.search));
  shell();
  render(content,'<p class="empty" role="status">正在加载…</p>');
  await refresh();
  const message=sessionStorage.getItem('platform-message');
  if(message) {sessionStorage.removeItem('platform-message');notify(message);}
}
start().catch(error=>render(app,'<main class="choose"><h1>平台暂时无法打开</h1><p class="error">'+e(error.message)+'</p>'+link('返回登录页','/login')+'</main>'));
