import {randomUUID} from 'node:crypto';
import {audit,fixedOptionKeys,optionKeys,projectDefaults,settings,transaction} from './db.mjs';
import {isProjectRegion} from './public/regions.mjs';

export const projectStates = {draft:'草稿',pending:'待审核',returned:'退回修改',approved:'审核通过',archived:'已归档'};
export const hourStates = {draft:'草稿',pending:'待审核',returned:'退回修改',approved:'审核通过'};
const editable = ['draft','returned'];
const formal = ['approved'];
export class Problem extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
export function requireThat(ok,message,status=400) {
  if (!ok) throw new Problem(status,message);
}
export const clean = value => typeof value==='string'?value.trim():'';
function field(value,label,max,required=true) {
  value=clean(value);
  requireThat((!required || value) && [...value].length<=max && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value),label+'必填时不可留空，且最多 '+max+' 字');
  return value;
}
function integer(value,min,max,label) {
  requireThat(value!=='' && value!=null && Number.isInteger(Number(value)) && Number(value)>=min && Number(value)<=max,label+'必须为 '+min+' 至 '+max+' 的整数');
  return Number(value);
}
export const projectNumber = id => 'XM-'+String(id).padStart(5,'0');
export function dateOK(value) {
  if (typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===value && value.slice(0,4)>='2000';
}
const clockOK = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const datetimeOK = value => value.length===16 && value[10]==='T' && dateOK(value.slice(0,10)) && clockOK(value.slice(11));
const dayMs = 86400000;
export function serviceDates(f) {
  if (f.serviceMode==='dates') return (f.days||[]).map(day=>day.date);
  if (!datetimeOK(f.rangeStart||'') || !datetimeOK(f.rangeEnd||'')) return [];
  const start=Date.parse(f.rangeStart.slice(0,10)), end=Date.parse(f.rangeEnd.slice(0,10));
  if (end<start || (end-start)/dayMs>=31) return [];
  const dates=[];
  for (let i=start;i<=end;i+=dayMs) dates.push(new Date(i).toISOString().slice(0,10));
  return dates;
}
function validateProject(db,user,data,status,existing) {
  const strict=status!=='draft' && status!=='returned';
  const f=data.fields||{}, cfg=settings(db);
  const name=field(data.name,'活动名称',150);
  const fields={};
  for (const [key,label] of Object.entries(optionKeys)) {
    if(fixedOptionKeys.includes(key)) {fields[key]=projectDefaults[key];continue;}
    const values=Array.isArray(f[key])?f[key]:clean(f[key])?[f[key]]:projectDefaults[key];
    requireThat(values.length<=30 && (key==='support'||values.length<=1),label+'的选项数量不正确');
    const old=existing?.fields[key]||[];
    fields[key]=[...new Set(values.map(value=>{
      value=field(value,label,120);
      requireThat(cfg.options[key].includes(value)||old.includes(value),label+'包含未配置选项');
      return value;
    }))];
    if (strict) requireThat(fields[key].length,label+'尚未选择。可请青协在系统设置中维护选项。');
  }
  fields.region=field(f.region??projectDefaults.region,'区域',120,strict);
  requireThat(!fields.region||isProjectRegion(fields.region)||fields.region===existing?.fields.region,'请选择有效的地区');
  fields.location=field(f.location??projectDefaults.location,'地点',250,strict);
  fields.serviceMode=f.serviceMode==='dates'?'dates':'range';
  fields.rangeStart=clean(f.rangeStart);
  fields.rangeEnd=clean(f.rangeEnd);
  const days=f.days??[];
  requireThat(Array.isArray(days)&&days.length<=31,'最多选择 31 个服务日期');
  fields.days=days.filter(d=>d?.date||d?.start||d?.end).map(d=>({date:clean(d.date),start:clean(d.start),end:clean(d.end)})).sort((a,b)=>a.date.localeCompare(b.date));
  if (fields.serviceMode==='dates') {
    if (strict) requireThat(fields.days.length,'请添加服务日期');
    const seen=new Set();
    for (const d of fields.days) {
      requireThat(dateOK(d.date)&&!seen.has(d.date),'服务日期无效或重复');
      requireThat(!strict&&!d.start&&!d.end || clockOK(d.start)&&clockOK(d.end)&&d.start<d.end,'请填写每个服务日的有效起止时间');
      seen.add(d.date);
    }
    fields.rangeStart=fields.rangeEnd='';
  } else {
    fields.days=[];
    const {rangeStart,rangeEnd}=fields;
    for(const value of [rangeStart,rangeEnd]) if (value) requireThat(datetimeOK(value),'服务时间有误');
    if(strict||rangeStart&&rangeEnd) requireThat(rangeStart<rangeEnd&&serviceDates(fields).length,'服务时间须按先后填写，覆盖日期最多 31 天');
  }
  const dates=serviceDates(fields);
  fields.registrationStart=clean(f.registrationStart);
  fields.registrationEnd=clean(f.registrationEnd);
  for(const value of [fields.registrationStart,fields.registrationEnd]) if(value) requireThat(datetimeOK(value),'报名时间格式有误');
  if(fields.registrationStart&&fields.registrationEnd)
    requireThat(fields.registrationStart<=fields.registrationEnd,'报名截止不能早于报名开始');
  if(dates.length&&fields.registrationEnd)
    requireThat(fields.registrationEnd.slice(0,10)<=dates.at(-1),'报名截止日期不得晚于最后一个服务日');
  fields.description=field(f.description,'活动描述',500,false);
  if(strict) requireThat([...fields.description.replace(/\s/g,'')].length>=50,'活动描述至少 50 字');
  requireThat(f.training==null||f.training===''||typeof f.training==='boolean','培训选项有误');
  fields.training=f.training===true;
  fields.beijingCode=field(f.beijingCode,'志愿北京项目编号',120,false);
  const positions=data.positions??[];
  requireThat(Array.isArray(positions)&&positions.length<=10,'每个项目最多 10 个岗位');
  const jobs=positions.map((job,index)=>{
    const name=field(job.name,'岗位名称',120,strict);
    const description=field(job.description,'岗位描述',1000,strict);
    const headcount=!strict&&(job.headcount===''||job.headcount==null)?1:integer(job.headcount,1,100000,'岗位人数');
    const ageMin=!strict&&(job.age_min===''||job.age_min==null)?0:integer(job.age_min,0,120,'最小年龄');
    const ageMax=!strict&&(job.age_max===''||job.age_max==null)?120:integer(job.age_max,ageMin,120,'最大年龄');
    return {seq:index+1,name,headcount,description,age_min:ageMin,age_max:ageMax};
  });
  const pics=data.pictures??[];
  requireThat(Array.isArray(pics)&&pics.length<=12,'最多上传 12 张活动图片');
  const poster=clean(data.poster);
  const ids=[...(poster?[poster]:[]),...pics];
  requireThat(new Set(ids).size===ids.length,'同一项目的图片不可重复');
  for (const id of ids) {
    requireThat(typeof id==='string','图片标识无效');
    const image=db.prepare('SELECT owner,width,height,length(content) AS bytes FROM media WHERE id=?').get(id);
    requireThat(image&&(image.owner===user.id||id===existing?.poster||existing?.pictures.includes(id)),'图片不存在或无权使用');
    if(id===poster) requireThat(image.width===300&&image.height===300&&image.bytes<=3*1024*1024,'海报必须为 300×300 像素，且不超过 3 MB');
  }
  return {name,fields,jobs,poster,pictures:pics,dates};
}

const userName = 'COALESCE(s.display_name,c.display_name)';
const projectColumns='p.*,d.name AS department,d.short,c.display_name AS creator,'+userName+' AS submitter';
const projectSource=' FROM projects p JOIN departments d ON d.id=p.department_id JOIN users c ON c.id=p.created_by LEFT JOIN users s ON s.id=p.submitted_by';
const projectBase='SELECT '+projectColumns+projectSource;
const hourColumns='h.*,d.name AS department,d.short,p.name AS project_name,v.name AS canonical_name,c.display_name AS creator,'+userName+' AS submitter';
const hourSource=' FROM hours h JOIN departments d ON d.id=h.department_id JOIN projects p ON p.id=h.project_id LEFT JOIN volunteers v ON v.number=h.volunteer_number JOIN users c ON c.id=h.created_by LEFT JOIN users s ON s.id=h.submitted_by';
const hourBase='SELECT '+hourColumns+hourSource;
function shownProject(row) {
  const old=JSON.parse(row.fields);
  const fields={...old,category:projectDefaults.category,checkRule:projectDefaults.checkRule,training:old.training===true};
  for(const key of ['checkStart','checkEnd','dailyMax']) delete fields[key];
  return {...row,number:projectNumber(row.id),fields};
}
const shownHour = row=>({...row,number:projectNumber(row.project_id),hours:row.centihours/100,name_mismatch:row.canonical_name!==null&&row.canonical_name!==row.volunteer_name});
export function projectOptions(db,departmentId,includeArchived=false) {
  const statuses=includeArchived?[...formal,'archived']:formal;
  const scope=departmentId===null?'':' AND p.department_id=?';
  const args=departmentId===null?statuses:[...statuses,departmentId];
  const rows=db.prepare('SELECT p.id,p.name,d.short FROM projects p JOIN departments d ON d.id=p.department_id'+
    ' WHERE p.deleted_at IS NULL AND p.status IN ('+statuses.map(()=>'?').join(',')+')'+scope+' ORDER BY p.id DESC').all(...args);
  return rows.map(p=>[p.id,projectNumber(p.id)+' · '+p.name+(departmentId===null?' · '+p.short:'')]);
}
export function pageInfo(total,query={}) {
  const size=Math.min(100,Math.max(10,Math.trunc(Number(query.size)||20)));
  const pages=Math.max(1,Math.ceil(total/size));
  const page=Math.min(pages,Math.max(1,Math.trunc(Number(query.page)||1)));
  return {total,page,pages,size};
}
function sqlPage(db,columns,source,where,args,order,query,show) {
  const filter=source+' WHERE '+where.join(' AND ');
  const page=pageInfo(db.prepare('SELECT count(*) AS n'+filter).get(...args).n,query);
  const items=db.prepare('SELECT '+columns+filter+' ORDER BY '+order+' LIMIT ? OFFSET ?')
    .all(...args,page.size,(page.page-1)*page.size).map(show);
  return {...page,items};
}
export function searchProjects(db,scope,query={}) {
  const where=['p.deleted_at IS NULL',query.archived==='1'?"p.status IN ('approved','archived')":"p.status='approved'"],args=[];
  byDepartment(where,args,scope,query,'p');
  if(query.lookup) {where.push('p.id=?');args.push(Number(query.lookup));}
  like(where,args,['p.name',"'XM-'||printf('%05d',p.id)",'d.name','d.short'],query.q);
  return sqlPage(db,'p.id,p.name,p.service_first,p.service_last,d.name AS department',
    ' FROM projects p JOIN departments d ON d.id=p.department_id',where,args,'p.id DESC',query,
    row=>({...row,number:projectNumber(row.id)}));
}
function byDepartment(where,args,departmentId,query,alias) {
  const dep=departmentId??(query.department?Number(query.department):null);
  if(dep!=null) {where.push(alias+'.department_id=?');args.push(dep);}
}
function like(where,args,columns,query) {
  if(!clean(query)) return;
  where.push('('+columns.map(c=>'instr(lower('+c+'),lower(?))>0').join(' OR ')+')');
  args.push(...columns.map(()=>clean(query).slice(0,200)));
}
function states(where,args,column,query,known) {
  if(!query) return;
  const valid=String(query).split(',').filter(key=>Object.hasOwn(known,key));
  if(valid.length) {where.push(column+' IN ('+valid.map(()=>'?').join(',')+')');args.push(...valid);}
}
function projectConditions(departmentId,query) {
  const where=['p.deleted_at IS NULL'],args=[];
  byDepartment(where,args,departmentId,query,'p');
  states(where,args,'p.status',query.status,projectStates);
  if(query.formal==='1') where.push('p.reviewed_at IS NOT NULL');
  if(query.project) {where.push('p.id=?');args.push(Number(query.project));}
  like(where,args,['p.name',"'XM-'||printf('%05d',p.id)"],query.q);
  like(where,args,[userName],query.submitter);
  if(dateOK(query.createdFrom)) {where.push("date(p.created_at,'+8 hours')>=?");args.push(query.createdFrom);}
  if(dateOK(query.createdTo)) {where.push("date(p.created_at,'+8 hours')<=?");args.push(query.createdTo);}
  if(dateOK(query.from)) {where.push('p.service_last>=?');args.push(query.from);}
  if(dateOK(query.to)) {where.push('p.service_first<=?');args.push(query.to);}
  return {where,args};
}
export function listProjects(db,departmentId,query={},limit=null,paged=false) {
  const {where,args}=projectConditions(departmentId,query);
  const from=dateOK(query.from)?query.from:'', to=dateOK(query.to)?query.to:'';
  const filtersDays=from||to;
  if(paged&&!filtersDays) return sqlPage(db,projectColumns,projectSource,where,args,'p.id DESC',query,shownProject);
  const sqlLimit=limit!==null&&!filtersDays;
  if(sqlLimit) args.push(limit);
  const rows=db.prepare(projectBase+' WHERE '+where.join(' AND ')+' ORDER BY p.id DESC'+(sqlLimit?' LIMIT ?':'')).all(...args).map(shownProject);
  if(!filtersDays) return rows;
  return rows.filter(p=>serviceDates(p.fields).some(d=>(!from||d>=from)&&(!to||d<=to))).slice(0,limit??rows.length);
}
export function projectStatsRows(db,departmentId,query,year,month) {
  const {where,args}=projectConditions(departmentId,query);
  const from=dateOK(query.from)?query.from:'', to=dateOK(query.to)?query.to:'';
  const filterDates=from||to||year||month;
  const source=clean(query.submitter)?projectSource:' FROM projects p';
  const rows=db.prepare('SELECT p.id,p.department_id,p.name'+(filterDates?',p.fields':'')+source+
    ' WHERE '+where.join(' AND ')+' ORDER BY p.id DESC').all(...args);
  if(!filterDates) return rows;
  return rows.filter(p=>serviceDates(JSON.parse(p.fields)).some(day=>(!from||day>=from)&&(!to||day<=to)&&
    (!year||day.startsWith(year))&&(!month||day.slice(5,7)===month)));
}
function history(db,table,key,id) {
  return db.prepare('SELECT r.*,u.display_name FROM '+table+' r JOIN users u ON u.id=r.actor WHERE '+key+'=? ORDER BY r.id DESC').all(id);
}
export function getProject(db,id,departmentId=null) {
  const row=db.prepare(projectBase+' WHERE p.id=? AND p.deleted_at IS NULL').get(id);
  requireThat(row&&(departmentId===null||row.department_id===departmentId),'项目不存在或无权访问',404);
  const project=shownProject(row);
  project.positions=db.prepare('SELECT seq,name,headcount,description,age_min,age_max FROM positions WHERE project_id=? ORDER BY seq').all(id);
  const images=db.prepare('SELECT media_id,kind FROM project_media WHERE project_id=? ORDER BY ord').all(id);
  project.poster=images.find(i=>i.kind==='poster')?.media_id||'';
  project.pictures=images.filter(i=>i.kind==='picture').map(i=>i.media_id);
  project.history=history(db,'project_reviews','project_id',id);
  return project;
}
function review(db,kind,id,user,from,to,note) {
  const [table,key]=kind==='project'?['project_reviews','project_id']:['hour_reviews','hour_id'];
  db.prepare('INSERT INTO '+table+'('+key+',actor,from_status,to_status,note) VALUES(?,?,?,?,?)').run(id,user.id,from,to,note);
}
function statusNote(value) {
  return field(value,'审批意见',2000,false);
}
const prefillStates=['draft','pending','returned'];
function savedPrefill(db,id) {
  return db.prepare('SELECT rows_json,saved_by FROM project_hour_prefills WHERE project_id=?').get(id);
}
export function prefillCount(db,id) {
  return db.prepare('SELECT json_array_length(rows_json) AS count FROM project_hour_prefills WHERE project_id=?').get(id)?.count??0;
}
export function getProjectPrefill(db,scope,id) {
  const row=db.prepare('SELECT id,name,status,department_id,version,service_first,service_last FROM projects WHERE id=? AND deleted_at IS NULL').get(id);
  requireThat(row&&row.department_id===scope,'项目不存在或无权访问',404);
  return {...row,number:projectNumber(id),editable:prefillStates.includes(row.status),rows:JSON.parse(savedPrefill(db,id)?.rows_json??'[]')};
}
export function saveProjectPrefill(db,user,scope,id,input) {
  return transaction(db,()=>{
    const project=getProjectPrefill(db,scope,id);
    const submit=input.submit===true;
    requireThat(project.editable,'项目已完成审核，请在时长录入中办理',409);
    requireThat(Number(input.version)===project.version,'项目已更新，请重新打开后编辑',409);
    requireThat(!submit||editable.includes(project.status),'该项目已提交审核，请刷新后操作',409);
    requireThat(Array.isArray(input.rows)&&input.rows.length<=2000,'最多可预填 2000 条时长记录');
    requireThat(!submit||input.rows.length>0,'请至少预填一条时长记录');
    const rows=input.rows.length?validHourRows(db,scope,input.rows.map(row=>row&&{
      project_id:id,activity_date:row.activity_date,volunteer_name:row.volunteer_name,
      volunteer_number:row.volunteer_number,hours:row.hours
    }),true):[];
    if(rows.length) {
      const values=rows.map(({value:{activity_date,volunteer_name,volunteer_number,hours}})=>({activity_date,volunteer_name,volunteer_number,hours}));
      db.prepare(`INSERT INTO project_hour_prefills VALUES (?,?,?)
        ON CONFLICT(project_id) DO UPDATE SET rows_json=excluded.rows_json,saved_by=excluded.saved_by`)
        .run(id,JSON.stringify(values),user.id);
    } else db.prepare('DELETE FROM project_hour_prefills WHERE project_id=?').run(id);
    audit(db,user,'保存预填时长','project',id,{count:project.rows.length},{count:rows.length});
    if(submit) submitProjectForReview(db,user,getProject(db,id,scope),'');
    else db.prepare('UPDATE projects SET version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(id);
    return {count:rows.length,version:project.version+1};
  });
}
function submitProjectPrefill(db,id) {
  const prefill=savedPrefill(db,id);
  if(!prefill) return;
  const rows=JSON.parse(prefill.rows_json).map(row=>({...row,project_id:id}));
  const checked=validHourRows(db,null,rows);
  const submitter=db.prepare('SELECT id,display_name FROM users WHERE id=?').get(prefill.saved_by);
  for(const row of checked) addHour(db,submitter,row.value,'pending');
  db.prepare('DELETE FROM project_hour_prefills WHERE project_id=?').run(id);
}
function saveProject(db,user,scope,id,data) {
  const admin=scope===null;
  const before=id?getProject(db,id,scope):null;
  if(before) {
    requireThat(admin||editable.includes(before.status),'该项目当前不可编辑',409);
    requireThat(Number(data.version)===before.version,'项目已更新，请重新打开后编辑',409);
  }
  const department=admin?integer(data.department_id,1,13,'所属部门'):scope;
  const status=admin?(data.status||before?.status||'draft'):(data.submit?'pending':before?.status||'draft');
  requireThat(Object.hasOwn(projectStates,status),'项目状态无效');
  requireThat(!admin||status!=='archived'||before,'请先建立项目，再归档');
  const note=before?.status!==status?statusNote(data.note):'';
  const validationStatus=!admin&&data.prepareSubmission===true?'pending':
    status==='archived'?(before?.reviewed_at?'approved':'draft'):status;
  const item=validateProject(db,user,data,validationStatus,before);
  const conflict=db.prepare('SELECT id FROM projects WHERE department_id=? AND name=? AND deleted_at IS NULL AND id<>?').get(department,item.name,id||0);
  requireThat(!conflict,'同一部门下已存在同名项目',409);
  const moving=before&&department!==before.department_id;
  if(before&&JSON.stringify(serviceDates(before.fields))!==JSON.stringify(item.dates)) {
    const dates=new Set(item.dates);
    const recorded=db.prepare('SELECT DISTINCT activity_date FROM hours WHERE project_id=? AND deleted_at IS NULL').all(id);
    requireThat(recorded.every(h=>dates.has(h.activity_date)),
      '已有时长记录超出修改后的服务日期，请先处理对应记录',409);
    const prefill=savedPrefill(db,id);
    requireThat(!prefill||JSON.parse(prefill.rows_json).every(h=>dates.has(h.activity_date)),
      '预填时长超出修改后的服务日期，请先调整项目的预填时长',409);
  }
  const fields=JSON.stringify(item.fields), first=item.dates[0]??null,last=item.dates.at(-1)??null;
  const reviewed=formal.includes(status);
  if(id) {
    db.prepare("UPDATE projects SET department_id=?,name=?,status=?,fields=?,service_first=?,service_last=?,updated_at=CURRENT_TIMESTAMP,version=version+1,reviewed_at=CASE WHEN ? THEN COALESCE(reviewed_at,CURRENT_TIMESTAMP) WHEN ? THEN reviewed_at END,submitted_at=CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE submitted_at END,submitted_by=CASE WHEN ? THEN ? ELSE submitted_by END WHERE id=?")
      .run(department,item.name,status,fields,first,last,+reviewed,+(status==='archived'),+(status==='pending'&&before.status!=='pending'),+(status==='pending'&&before.status!=='pending'),user.id,id);
  } else {
    id=Number(db.prepare("INSERT INTO projects(department_id,name,status,fields,service_first,service_last,created_by,submitted_by,submitted_at,reviewed_at) VALUES(?,?,?,?,?,?,?,?,CASE WHEN ? THEN CURRENT_TIMESTAMP END,CASE WHEN ? THEN CURRENT_TIMESTAMP END)")
      .run(department,item.name,status,fields,first,last,user.id,status==='pending'?user.id:null,+(status==='pending'),+reviewed).lastInsertRowid);
  }
  db.prepare('DELETE FROM positions WHERE project_id=?').run(id);
  const addJob=db.prepare('INSERT INTO positions VALUES(?,?,?,?,?,?,?)');
  for(const j of item.jobs) addJob.run(id,j.seq,j.name,j.headcount,j.description,j.age_min,j.age_max);
  db.prepare('DELETE FROM project_media WHERE project_id=?').run(id);
  const addMedia=db.prepare('INSERT INTO project_media VALUES(?,?,?,?)');
  if(item.poster) addMedia.run(id,item.poster,'poster',0);
  item.pictures.forEach((media,i)=>addMedia.run(id,media,'picture',i));
  if(before?.status!==status) review(db,'project',id,user,before?.status??null,status,note);
  if(moving) {
    const related=db.prepare('SELECT * FROM hours WHERE project_id=? AND deleted_at IS NULL').all(id);
    for(const h of related) {
      db.prepare('UPDATE hours SET department_id=?,updated_at=CURRENT_TIMESTAMP,version=version+1 WHERE id=?').run(department,h.id);
      audit(db,user,'转移项目联动','hour',h.id,h,db.prepare('SELECT * FROM hours WHERE id=?').get(h.id));
    }
  }
  if(reviewed&&before&&before.status!=='approved') submitProjectPrefill(db,id);
  const after=getProject(db,id);
  audit(db,user,before?'修改':'新增','project',id,before,after);
  return after;
}
export const writeProject=(db,user,scope,id,data)=>transaction(db,()=>saveProject(db,user,scope,id,data));
export function archiveOrDeleteProject(db,user,id,version) {
  return transaction(db,()=>{
    const before=getProject(db,id);
    requireThat(Number(version)===before.version,'项目已更新，请刷新后重试',409);
    const related=db.prepare('SELECT count(*) AS n FROM hours WHERE project_id=?').get(id).n;
    if(before.status==='draft'&&related===0&&!before.submitted_at&&!before.reviewed_at&&before.history.every(row=>row.to_status==='draft')) {
      db.prepare('DELETE FROM projects WHERE id=?').run(id);
      audit(db,user,'删除草稿','project',id,before);
      return {removed:true,related};
    }
    changeProject(db,user,before,'archived','通过删除或归档操作归档');
    return {archived:true,related};
  });
}
function changeProject(db,user,before,status,note) {
  if(before.status===status) return;
  if(formal.includes(status)) validateProject(db,user,before,status,before);
  db.prepare("UPDATE projects SET status=?,updated_at=CURRENT_TIMESTAMP,version=version+1,reviewed_at=CASE WHEN ? THEN COALESCE(reviewed_at,CURRENT_TIMESTAMP) WHEN ? THEN reviewed_at END WHERE id=?")
    .run(status,+formal.includes(status),+(status==='archived'),before.id);
  review(db,'project',before.id,user,before.status,status,note);
  if(formal.includes(status)) submitProjectPrefill(db,before.id);
  audit(db,user,'状态变更','project',before.id,before,getProject(db,before.id));
}
function submitProjectForReview(db,user,project,note) {
  validateProject(db,user,project,'pending',project);
  db.prepare('UPDATE projects SET submitted_at=CURRENT_TIMESTAMP,submitted_by=? WHERE id=?').run(user.id,project.id);
  changeProject(db,user,project,'pending',note);
}

export function parseHours(value) {
  const string=typeof value==='number'?String(value):clean(value);
  requireThat(/^\d+(?:\.\d{1,2})?$/.test(string)&&Number(string)<=24,'服务时长须为 0 至 24 小时，最多两位小数');
  return Math.round(Number(string)*100);
}
function volunteerNumber(pattern,value) {
  value=field(value,'志愿者编号',80,false).normalize('NFC');
  if(!value) return null;
  requireThat(/^[\p{L}\p{N}_./-]+$/u.test(value)&&/[\p{L}\p{N}]/u.test(value)&&(!pattern||[...value].every(c=>pattern.includes(c))), '志愿者编号格式有误，请按文本录入');
  return value;
}
function hourValidation(db,scope) {
  const columns='SELECT id,name,department_id,status,fields FROM projects WHERE deleted_at IS NULL';
  const scopeFilter=scope===null?'':' AND department_id=?';
  const scopeArgs=scope===null?[]:[scope];
  const byId=db.prepare(columns+' AND id=?'+scopeFilter);
  const byName=db.prepare(columns+' AND name=?'+scopeFilter+' LIMIT 2');
  const base='SELECT id FROM hours WHERE project_id=? AND activity_date=? AND deleted_at IS NULL AND id<>?';
  const withNumber=db.prepare(base+' AND volunteer_number=?');
  const withoutNumber=db.prepare(base+' AND volunteer_number IS NULL AND volunteer_name=? AND centihours=?');
  const canonical=db.prepare('SELECT name FROM volunteers WHERE number=?');
  const pattern=settings(db).volunteerPattern;
  const projects=new Map();
  return {pattern,withNumber,withoutNumber,canonical,project(row) {
    const name=clean(row.project), number=name.match(/^XM-(\d+)$/i);
    const id=row.project_id?Number(row.project_id):number?Number(number[1]):null;
    const key=id??name;
    if(!projects.has(key)) {
      const matches=id===null?byName.all(name,...scopeArgs):null;
      requireThat(!matches||matches.length<2,'存在同名项目，请使用项目编号');
      const record=matches?matches[0]:byId.get(id,...scopeArgs);
      requireThat(record,'项目不存在或无权访问',404);
      const project={...record,dates:new Set(serviceDates(JSON.parse(record.fields)))};
      projects.set(key,project);
      projects.set(record.id,project);
    }
    return projects.get(key);
  }};
}
function validateHour(db,scope,row,exclude=0,checks=hourValidation(db,scope),prefill=false) {
  const project=checks.project(row);
  const old=exclude&&project.status==='archived'?db.prepare('SELECT project_id FROM hours WHERE id=?').get(exclude):null;
  requireThat((prefill?prefillStates.includes(project.status):formal.includes(project.status))||
    (project.status==='archived'&&old?.project_id===project.id&&scope===null),'请选择已审核且可办理时长的项目');
  const activity_date=clean(row.activity_date);
  requireThat(dateOK(activity_date)&&project.dates.has(activity_date),'活动日期须在项目服务日期内');
  const volunteer_name=field(row.volunteer_name,'志愿者姓名',100);
  const volunteer_number=volunteerNumber(checks.pattern,row.volunteer_number);
  const centihours=parseHours(row.hours);
  const matchArgs=[project.id,activity_date,exclude];
  const existing=volunteer_number?
    checks.withNumber.get(...matchArgs,volunteer_number):checks.withoutNumber.get(...matchArgs,volunteer_name,centihours);
  requireThat(!existing,volunteer_number?'该志愿者在同一项目同一日期已有记录':'已有姓名、日期和时长均相同的无编号记录。若为不同志愿者，请补充编号区分');
  const canonical=scope===null&&volunteer_number?checks.canonical.get(volunteer_number):null;
  return {project_id:project.id,project_name:project.name,department_id:project.department_id,activity_date,volunteer_name,
    volunteer_number,centihours,hours:centihours/100,mismatch:scope===null&&!!canonical&&canonical.name!==volunteer_name};
}
function checkHourRows(db,scope,rows,prefill=false) {
  requireThat(Array.isArray(rows)&&rows.length>0&&rows.length<=2000,'每批须为 1 至 2000 条记录');
  const seen=new Set(), names=new Map();
  const checks=hourValidation(db,scope);
  return rows.map((row,i)=>{
    try {
      requireThat(row&&typeof row==='object','记录格式无效');
      requireThat(!row.import_error,row.import_error);
      const value=validateHour(db,scope,row,0,checks,prefill);
      const identity=value.volunteer_number?[value.volunteer_number]:[null,value.volunteer_name,value.centihours];
      const key=JSON.stringify([value.project_id,value.activity_date,...identity]);
      requireThat(!seen.has(key),'同一批次包含重复记录');
      seen.add(key);
      const old=value.volunteer_number?names.get(value.volunteer_number):null;
      if(value.volunteer_number) names.set(value.volunteer_number,old||value.volunteer_name);
      return {line:row.line||i+1, value, warning:value.mismatch||(old&&old!==value.volunteer_name)?'同一志愿者编号出现不同姓名，已提示管理员核查':''};
    } catch(error) {
      if(!(error instanceof Problem)) throw error;
      return {line:row?.line||i+1,error:error.message};
    }
  });
}
export const previewHours=(db,scope,rows)=>checkHourRows(db,scope,rows);
function validHourRows(db,scope,rows,prefill=false) {
  const checked=checkHourRows(db,scope,rows,prefill);
  const errors=checked.filter(r=>r.error);
  if(errors.length) throw new Problem(400,errors.slice(0,6).map(r=>'第 '+r.line+' 行 '+r.error).join('；'));
  return checked;
}
function addHour(db,user,value,status) {
  if(value.volunteer_number)
    db.prepare('INSERT OR IGNORE INTO volunteers(number,name) VALUES(?,?)').run(value.volunteer_number,value.volunteer_name);
  const id=Number(db.prepare("INSERT INTO hours(project_id,department_id,activity_date,volunteer_number,volunteer_name,centihours,status,created_by,submitted_by,submitted_at,reviewed_at) VALUES(?,?,?,?,?,?,?,?,?,CASE WHEN ? THEN CURRENT_TIMESTAMP END,CASE WHEN ? THEN CURRENT_TIMESTAMP END)")
    .run(value.project_id,value.department_id,value.activity_date,value.volunteer_number,value.volunteer_name,value.centihours,
      status,user.id,status==='pending'?user.id:null,+(status==='pending'),+(status==='approved')).lastInsertRowid);
  review(db,'hour',id,user,null,status,'');
  audit(db,user,'新增','hour',id,null,getHour(db,id));
  return id;
}
export function addHours(db,user,scope,rows,status) {
  requireThat((scope===null?['draft','pending','approved']:['draft','pending']).includes(status),'时长状态无效');
  return transaction(db,()=>{
    const checked=validHourRows(db,scope,rows);
    return {ids:checked.map(r=>addHour(db,user,r.value,status)),warnings:checked.filter(r=>r.warning).length};
  });
}
function hourConditions(departmentId,query) {
  const where=['h.deleted_at IS NULL'],args=[];
  byDepartment(where,args,departmentId,query,'h');
  states(where,args,'h.status',query.status,hourStates);
  if(query.project) {where.push('h.project_id=?');args.push(Number(query.project));}
  if(dateOK(query.from)) {where.push('h.activity_date>=?');args.push(query.from);}
  if(dateOK(query.to)) {where.push('h.activity_date<=?');args.push(query.to);}
  if(/^\d{4}$/.test(query.year||'')) {where.push('substr(h.activity_date,1,4)=?');args.push(query.year);}
  if(/^(?:0[1-9]|1[0-2])$/.test(query.month||'')) {where.push('substr(h.activity_date,6,2)=?');args.push(query.month);}
  like(where,args,['h.volunteer_number','h.volunteer_name','p.name'],query.q);
  like(where,args,['h.volunteer_name','v.name'],query.name);
  if(clean(query.number)) {where.push('h.volunteer_number=?');args.push(clean(query.number));}
  return {where,args};
}
export function hourStatsRows(db,departmentId,query) {
  const {where,args}=hourConditions(departmentId,query);
  const joinVolunteers=clean(query.name)?' LEFT JOIN volunteers v ON v.number=h.volunteer_number':'';
  return db.prepare('SELECT h.project_id,h.department_id,h.activity_date,h.volunteer_number,h.centihours,p.name AS project_name'+
    ' FROM hours h JOIN projects p ON p.id=h.project_id'+joinVolunteers+' WHERE '+where.join(' AND ')+' ORDER BY h.id DESC').iterate(...args);
}
export function listHours(db,departmentId,query={},limit=null,paged=false) {
  const {where,args}=hourConditions(departmentId,query);
  const show=row=>{
    const result=shownHour(row);
    if(departmentId!==null) {delete result.canonical_name;delete result.name_mismatch;}
    return result;
  };
  if(paged) return sqlPage(db,hourColumns,hourSource,where,args,'h.id DESC',query,show);
  if(limit!==null) args.push(limit);
  return db.prepare(hourBase+' WHERE '+where.join(' AND ')+' ORDER BY h.id DESC'+(limit!==null?' LIMIT ?':'')).all(...args).map(show);
}
export function projectHourSummary(db,id,query={}) {
  const {centihours,approved}=db.prepare("SELECT coalesce(sum(centihours),0) AS centihours,count(*) AS approved FROM hours WHERE project_id=? AND status='approved' AND deleted_at IS NULL").get(id);
  return {hours:centihours/100,approved,records:listHours(db,null,{project:id,page:query.hourPage},null,true)};
}
export function projectVolunteerRecords(db,id,pagination=null) {
  const columns='id,activity_date,volunteer_name,volunteer_number,centihours/100.0 AS hours,status';
  const where=['project_id=?','deleted_at IS NULL'];
  if(pagination) return sqlPage(db,columns,' FROM hours',where,[id],'id DESC',pagination,row=>row);
  return db.prepare('SELECT '+columns+' FROM hours WHERE '+where.join(' AND ')+' ORDER BY id DESC').all(id);
}
export function getHour(db,id,scope=null) {
  const row=db.prepare(hourBase+' WHERE h.id=? AND h.deleted_at IS NULL').get(id);
  requireThat(row&&(scope===null||scope===row.department_id),'时长记录不存在或无权访问',404);
  const result={...shownHour(row),history:history(db,'hour_reviews','hour_id',id)};
  if(scope!==null) {delete result.canonical_name;delete result.name_mismatch;}
  return result;
}
export function editHour(db,user,scope,id,row) {
  return transaction(db,()=>{
    const before=getHour(db,id,scope);
    requireThat(scope===null||editable.includes(before.status),'该时长记录当前不可编辑',409);
    requireThat(Number(row.version)===before.version,'时长记录已更新，请重新打开后编辑',409);
    const status=scope===null?(row.status||before.status):(row.submit?'pending':before.status);
    requireThat(Object.hasOwn(hourStates,status),'时长状态无效');
    const note=before.status===status?'':statusNote(row.note);
    const h=validateHour(db,scope,row,id);
  if(h.volunteer_number)
    db.prepare('INSERT OR IGNORE INTO volunteers(number,name) VALUES(?,?)').run(h.volunteer_number,h.volunteer_name);
    db.prepare("UPDATE hours SET project_id=?,department_id=?,activity_date=?,volunteer_number=?,volunteer_name=?,centihours=?,status=?,updated_at=CURRENT_TIMESTAMP,version=version+1,reviewed_at=CASE WHEN ? THEN COALESCE(reviewed_at,CURRENT_TIMESTAMP) END,submitted_at=CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE submitted_at END,submitted_by=CASE WHEN ? THEN ? ELSE submitted_by END WHERE id=?")
      .run(h.project_id,h.department_id,h.activity_date,h.volunteer_number,h.volunteer_name,h.centihours,status,+(status==='approved'),
        +(status==='pending'&&before.status!=='pending'),+(status==='pending'&&before.status!=='pending'),user.id,id);
    if(before.status!==status) review(db,'hour',id,user,before.status,status,note);
    const after=getHour(db,id,scope);
    audit(db,user,'修改','hour',id,before,after);
    return after;
  });
}
export function deleteHour(db,user,id,version) {
  return transaction(db,()=>{
    const before=getHour(db,id);
    requireThat(Number(version)===before.version,'时长记录已更新，请刷新后重试',409);
    db.prepare('UPDATE hours SET deleted_at=CURRENT_TIMESTAMP,version=version+1 WHERE id=?').run(id);
    audit(db,user,'删除','hour',id,before,db.prepare('SELECT * FROM hours WHERE id=?').get(id));
    return {removed:true};
  });
}
export function batch(db,user,scope,kind,data) {
  const isProject=kind==='project';
  const states=isProject?projectStates:hourStates;
  const status=data.status;
  requireThat(Object.hasOwn(states,status),'审核状态无效');
  requireThat(scope===null?['approved','returned',...(isProject?['archived']:[])].includes(status):status==='pending','无权执行该操作',403);
  const note=statusNote(data.note);
  requireThat(Array.isArray(data.items)&&data.items.length>0&&data.items.length<=500,'请选择 1 至 500 条记录');
  const ids=new Set(data.items.map(row=>Number(row.id)));
  requireThat(ids.size===data.items.length&&[...ids].every(id=>Number.isSafeInteger(id)&&id>0),'批次包含无效或重复的记录');
  return transaction(db,()=>{
    const checks=isProject||status==='returned'?null:hourValidation(db,scope);
    for(const item of data.items) {
      const id=Number(item.id);
      const before=isProject?getProject(db,id,scope):getHour(db,id,scope);
      requireThat(Number(item.version)===before.version,'选中记录已被更新，请刷新后重试',409);
      if(status==='pending') requireThat(editable.includes(before.status),'只能提交草稿或退回的记录',409);
      else if(status!=='archived') requireThat(before.status==='pending','所选记录须全部为待审核状态',409);
      if(isProject) {
        if(status==='pending') submitProjectForReview(db,user,before,note);
        else changeProject(db,user,before,status,note);
      } else {
        if(checks) validateHour(db,scope,before,id,checks);
        db.prepare("UPDATE hours SET status=?,updated_at=CURRENT_TIMESTAMP,version=version+1,reviewed_at=CASE WHEN ? THEN CURRENT_TIMESTAMP END,submitted_at=CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE submitted_at END,submitted_by=CASE WHEN ? THEN ? ELSE submitted_by END WHERE id=?")
          .run(status,+(status==='approved'),+(status==='pending'),+(status==='pending'),user.id,id);
        review(db,'hour',id,user,before.status,status,note);
        audit(db,user,'状态变更','hour',id,before,getHour(db,id,scope));
      }
    }
    return {count:ids.size};
  });
}
export function uploadImage(db,user,file,content,kind) {
  const png=Buffer.from([137,80,78,71,13,10,26,10]);
  let width=0,height=0,mime='';
  requireThat(Buffer.isBuffer(content)&&content.length>=24&&content.length<=3*1024*1024,'图片最大 3 MB');
  if(content.subarray(0,8).equals(png)&&content.readUInt32BE(8)===13&&content.toString('ascii',12,16)==='IHDR') {
    mime='image/png';width=content.readUInt32BE(16);height=content.readUInt32BE(20);
    let cursor=8, data=false, end=false;
    while(cursor+12<=content.length) {
      const length=content.readUInt32BE(cursor);
      if(length>content.length-cursor-12) break;
      const type=content.toString('ascii',cursor+4,cursor+8);
      if(type==='IDAT'&&length>0) data=true;
      cursor+=length+12;
      if(type==='IEND'&&length===0) {end=cursor===content.length;break;}
    }
    requireThat(data&&end,'PNG 图片文件不完整');
  } else if(content.readUInt16BE(0)===0xffd8&&content.readUInt16BE(content.length-2)===0xffd9) {
    mime='image/jpeg';
    for(let i=2;i+8<content.length;) {
      if(content[i]!==255) break;
      while(content[i]===255) i++;
      const mark=content[i++];
      if(mark===0xda||mark===0xd9) break;
      const length=content.readUInt16BE(i);
      if(length<2||i+length>content.length) break;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(mark)&&length>=8) {
        height=content.readUInt16BE(i+3);width=content.readUInt16BE(i+5);break;
      }
      i+=length;
    }
  }
  requireThat(width>0&&height>0&&width<=10000&&height<=10000,'请选择有效的 PNG 或 JPEG 图片');
  if(kind==='poster') requireThat(width===300&&height===300,'活动海报必须为 300×300 像素');
  const id=randomUUID();
  db.prepare('INSERT INTO media(id,owner,name,mime,content,width,height) VALUES(?,?,?,?,?,?,?)')
    .run(id,user.id,field(file,'图片名称',220),mime,content,width,height);
  return {id,width,height};
}
