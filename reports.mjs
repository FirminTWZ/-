import {audit} from './db.mjs';
import {clean,dateOK,getProject,listProjects,listHours,projectStatsRows,hourStatsRows,pageInfo,projectStates,hourStates,requireThat,projectVolunteerRecords} from './business.mjs';
import {workbook,zip,importHeaders} from './xlsx.mjs';

export function pageRows(rows,query={}) {
  const key=clean(query.sort);
  if(key&&rows.length&&Object.hasOwn(rows[0],key)&&typeof rows[0][key]!=='object') {
    const dir=query.dir==='desc'?-1:1;
    rows.sort((a,b)=>dir*(typeof a[key]==='number'&&typeof b[key]==='number'?a[key]-b[key]:
      String(a[key]??'').localeCompare(String(b[key]??''),'zh-CN',{numeric:true})));
  }
  const info=pageInfo(rows.length,query);
  return {...info,items:rows.slice((info.page-1)*info.size,info.page*info.size)};
}
const group=()=>({centihours:0,visits:0,unnumbered:0,numbers:new Set(),projects:new Set()});
function accumulate(groups,id,hour) {
  let value=groups.get(id);
  if(!value) {
    value=group();
    groups.set(id,value);
  }
  value.centihours+=hour.centihours;
  value.visits++;
  value.projects.add(hour.project_id);
  if(hour.volunteer_number) value.numbers.add(hour.volunteer_number);
  else value.unnumbered++;
}
function summary(value) {
  if(!value) return {hours:0,visits:0,people:0,unnumbered:0,projectCount:0};
  return {hours:value.centihours/100,visits:value.visits,people:value.numbers.size,unnumbered:value.unnumbered,
    projectCount:value.projects.size};
}
export function statistics(db,scope,query={},paged=false) {
  const pending=scope===null&&query.status==='pending';
  const status=pending?'pending':'approved';
  const year=/^\d{4}$/.test(query.year||'')?query.year:'';
  const month=/^(?:0[1-9]|1[0-2])$/.test(query.month||'')?query.month:'';
  const totals=new Map(), byDepartment=new Map(), byProject=new Map(), activityNames=new Map(), months=new Map(), years=new Map();
  for(const row of hourStatsRows(db,scope,{...query,status})) {
    const monthKey=row.activity_date.slice(0,7);
    accumulate(totals,'all',row);
    accumulate(byDepartment,row.department_id,row);
    accumulate(byProject,row.project_id,row);
    accumulate(months,monthKey,row);
    accumulate(years,monthKey.slice(0,4),row);
    if(!activityNames.has(row.project_id)) activityNames.set(row.project_id,row.project_name);
  }
  let projects=projectStatsRows(db,scope,{...query,q:'',status:pending?'pending':'',formal:pending?'':'1'},year,month);
  if(clean(query.name)||clean(query.number)) projects=projects.filter(p=>byProject.has(p.id));
  const departments=db.prepare('SELECT id,name,short FROM departments ORDER BY id').all().filter(d=>(scope===null||d.id===scope)&&
    (!query.department||scope!==null||d.id===Number(query.department)));
  const projectCounts=new Map();
  for(const p of projects) projectCounts.set(p.department_id,(projectCounts.get(p.department_id)||0)+1);
  const department=departments.map(d=>({id:d.id,label:d.name,short:d.short,...summary(byDepartment.get(d.id)),projectCount:projectCounts.get(d.id)||0}));
  const projectNames=new Map(projects.map(p=>[p.id,p.name]));
  for(const [id,name] of activityNames) if(!projectNames.has(id)) projectNames.set(id,name);
  const project=[...projectNames].map(([id,label])=>({id,label,...summary(byProject.get(id))}));
  if(year&&!month) {
    for(let i=1;i<=12;i++) {
      const id=year+'-'+String(i).padStart(2,'0');
      if(!months.has(id)) months.set(id,null);
    }
  }
  const periodRows=groups=>[...groups.keys()].sort().map(id=>({id,label:id,...summary(groups.get(id))}));
  return {status,...summary(totals.get('all')),projectCount:projects.length,department,
    project:paged?pageRows(project,{page:query.projectPage}):project,months:periodRows(months),years:periodRows(years)};
}
export function dashboard(db,scope) {
  const scoped=scope===null?'':' AND department_id=?', args=scope===null?[]:[scope];
  const projects=db.prepare(`SELECT department_id, count(*) AS projectCount, count(reviewed_at) AS approved,
    count(*) FILTER (WHERE status='pending') AS pending, count(*) FILTER (WHERE status='returned') AS returned
    FROM projects WHERE deleted_at IS NULL`+scoped+' GROUP BY department_id').all(...args);
  const hours=db.prepare(`SELECT department_id, count(*) AS visits, sum(centihours) AS centihours,
    count(DISTINCT volunteer_number) AS people,count(*) FILTER (WHERE volunteer_number IS NULL) AS unnumbered
    FROM hours WHERE deleted_at IS NULL AND status='approved'`+
    scoped+' GROUP BY department_id').all(...args);
  const people=scope!==null?hours[0]?.people??0:db.prepare("SELECT count(DISTINCT volunteer_number) AS n FROM hours WHERE deleted_at IS NULL AND status='approved'").get().n;
  const pendingHours=db.prepare("SELECT count(*) AS n FROM hours WHERE deleted_at IS NULL AND status='pending'"+scoped).get(...args).n;
  const projectByDepartment=new Map(projects.map(row=>[row.department_id,row]));
  const hoursByDepartment=new Map(hours.map(row=>[row.department_id,row]));
  const department=db.prepare('SELECT id,name AS label FROM departments'+(scope===null?'':' WHERE id=?')+' ORDER BY id').all(...args).map(d=>{
    const row=hoursByDepartment.get(d.id);
    return {...d,projectCount:projectByDepartment.get(d.id)?.projectCount??0,hours:(row?.centihours??0)/100,
      people:row?.people??0,visits:row?.visits??0,...(row?{centihours:row.centihours}:{})};
  });
  const sum=(rows,key)=>rows.reduce((total,row)=>total+row[key],0);
  return {totalProjects:sum(projects,'projectCount'),approvedProjects:sum(projects,'approved'),
    pendingProjects:sum(projects,'pending'),returnedProjects:sum(projects,'returned'),
    pendingHours,visits:sum(hours,'visits'),people,unnumbered:sum(hours,'unnumbered'),hours:sum(hours,'centihours')/100,
    department,recentProjects:listProjects(db,scope,{},6).map(({fields,...p})=>p),recentHours:listHours(db,scope,{},6),
    recentLogs:scope===null?db.prepare('SELECT id,actor_name,action,entity,entity_id,at FROM audit ORDER BY id DESC LIMIT 6').all():[]};
}
export function volunteers(db,query={},number=null) {
  const where=number===null?'':' WHERE number=?', args=number===null?[]:[number];
  const profiles=db.prepare('SELECT number,name,created_at FROM volunteers'+where+' ORDER BY number').all(...args);
  const byNumber=new Map(profiles.map(v=>[v.number,{...v,centihours:0,visits:0,projects:new Set(),mismatches:new Set(),matched:false}]));
  const hours=db.prepare('SELECT h.id,h.project_id,h.department_id,h.activity_date,h.volunteer_number,h.volunteer_name,h.centihours,h.status,p.name AS project_name'+
    ' FROM hours h JOIN projects p ON p.id=h.project_id WHERE h.deleted_at IS NULL'+
    (number===null?'':' AND h.volunteer_number=?')+' ORDER BY h.id DESC').iterate(...args);
  const department=Number(query.department)||null, project=Number(query.project)||null;
  const from=dateOK(query.from)?query.from:null, to=dateOK(query.to)?query.to:null;
  const scope=department||project||from||to;
  const search=clean(query.q).toLowerCase();
  const matches=value=>!search||value.toLowerCase().includes(search);
  const unnumbered=[];
  for(const h of hours) {
    const matched=(!department||h.department_id===department)&&(!project||h.project_id===project)&&
      (!from||h.activity_date>=from)&&(!to||h.activity_date<=to);
    const approved=h.status==='approved';
    if(!h.volunteer_number) {
      if(matched&&matches(h.volunteer_name)) unnumbered.push({number:null,name:h.volunteer_name,hourId:h.id,status:h.status,
        activityDate:h.activity_date,projectName:h.project_name,hours:approved?h.centihours/100:0,
        visits:+approved,projectCount:+approved,mismatches:[]});
      continue;
    }
    const profile=byNumber.get(h.volunteer_number);
    if(!profile) continue;
    if(matched) profile.matched=true;
    if(h.volunteer_name!==profile.name) profile.mismatches.add(h.volunteer_name);
    if(approved) {
      profile.centihours+=h.centihours;
      profile.visits++;
      profile.projects.add(h.project_id);
    }
  }
  const numbered=profiles.map(v=>byNumber.get(v.number)).filter(v=>
    (!scope||v.matched)&&[v.number,v.name,...v.mismatches].some(matches)).map(v=>
    ({number:v.number,name:v.name,created_at:v.created_at,hours:v.centihours/100,visits:v.visits,
      projectCount:v.projects.size,mismatches:[...v.mismatches]}));
  return [...numbered,...unnumbered];
}
const hourSheet=(rows,name='时长明细')=>({name,textColumns:[4],rows:[
  ['项目编号','活动名称','所属部门','活动日期','志愿者编号','志愿者姓名','志愿服务时长（小时）','状态','提交人','提交时间（北京时间）'],...rows.map(h=>
    [h.number,h.project_name,h.department,h.activity_date,h.volunteer_number,h.volunteer_name,h.hours,hourStates[h.status],h.submitter,localTime(h.submitted_at)])]});
export function localTime(value) {
  if(!value) return '';
  const date=new Date(value.replace(' ','T')+'Z');
  return Number.isFinite(+date)?new Date(+date+8*3600000).toISOString().slice(0,19).replace('T',' '):value;
}
const showDate=value=>(value||'').replace('T',' ');
export const beijingFields = p => {
  const f=p.fields;
  const dateRange=f.serviceMode==='dates'?f.days.map(d=>d.date+' '+d.start+'–'+d.end).join('；'):[showDate(f.rangeStart),showDate(f.rangeEnd)].filter(Boolean).join(' 至 ');
  return [
    ['活动名称',p.name],['服务对象',f.audience.join('、')],['区域',f.region],['地点',f.location],['服务类别',f.category.join('、')],
    ['服务时间',dateRange],['报名起止时间',[showDate(f.registrationStart),showDate(f.registrationEnd)].filter(Boolean).join(' 至 ')],
    ['打卡规则',f.checkRule.join('、')],['志愿者招募范围',f.recruitment.join('、')],['志愿者保障',f.support.join('、')],
    ['活动描述',f.description],['活动海报',p.poster?'活动海报':''],['活动图片',p.pictures.length?p.pictures.length+' 张活动图片':''],
    ['是否需要观看培训视频',f.training?'是':'否']
  ];
};
export function projectBook(projects) {
  const headers=projects[0]?beijingFields(projects[0]).map(f=>f[0]):beijingFields({name:'',poster:'',pictures:[],fields:{
    audience:[],category:[],checkRule:[],recruitment:[],support:[]
  }}).map(f=>f[0]);
  return [
    {name:'项目汇总',textColumns:[0],rows:[['项目编号','所属部门','项目状态','活动名称','服务首日','服务末日','提交人','提交时间（北京时间）','志愿北京项目编号'],
      ...projects.map(p=>[p.number,p.department,projectStates[p.status],p.name,p.service_first,p.service_last,p.submitter,localTime(p.submitted_at),p.fields.beijingCode])]},
    {name:'志愿北京申报字段',textColumns:[0],rows:[['项目编号',...headers],...projects.map(p=>[p.number,...beijingFields(p).map(x=>x[1])])]},
    {name:'岗位信息',textColumns:[0],rows:[['项目编号','排序','岗位名称','岗位人数','岗位描述','最小年龄','最大年龄'],...projects.flatMap(p=>p.positions.map(j=>[p.number,j.seq,j.name,j.headcount,j.description,j.age_min,j.age_max]))]}
  ];
}
function projectVolunteerSheet(db,id,name) {
  return {name,textColumns:[1],rows:[['志愿者姓名','志愿者编号','志愿时长（小时）','活动日期','审批状态'],
    ...projectVolunteerRecords(db,id).map(h=>[h.volunteer_name,h.volunteer_number??'',h.hours,h.activity_date,hourStates[h.status]])]};
}
function packageProject(db,project,sheets) {
  const files={'项目申报信息.xlsx':workbook(sheets)};
  const ids=[...(project.poster?[project.poster]:[]),...project.pictures];
  ids.forEach((id,i)=>{
    const m=db.prepare('SELECT mime,content FROM media WHERE id=?').get(id);
    if(m) files[(project.poster&&i===0?'活动海报':'活动图片-'+(project.poster?i:i+1))+(m.mime==='image/png'?'.png':'.jpg')]=Buffer.from(m.content);
  });
  return zip(files);
}
export function exportData(db,user,scope,type,query) {
  let sheets,name;
  if(type==='template') {
    name='时长批量录入模板';
    sheets=[{name:'时长录入',textColumns:[0,3],rows:[importHeaders]},
      {name:'填写说明',rows:[['字段','填写说明'],['项目编号或活动名称','推荐填写平台项目编号，例如 XM-00001'],['活动日期','使用 YYYY-MM-DD 或 Excel 日期'],['志愿者编号','选填，填写时按文本录入以保留前导零'],['志愿服务时长','单位小时，最多两位小数']]}];
  } else if(type==='hours') {
    name='志愿服务时长明细';sheets=[hourSheet(listHours(db,scope,query))];
  } else if(type==='project-hours') {
    requireThat(scope===null,'无权导出项目时长明细',403);
    const id=Number(query.project);
    requireThat(Number.isSafeInteger(id)&&id>0,'请选择要导出的项目');
    const project=getProject(db,id);
    name=project.number+'-志愿时长明细';
    sheets=[projectVolunteerSheet(db,id,'项目时长明细')];
  } else if(type==='volunteers') {
    requireThat(scope===null,'无权导出全系志愿者资料',403);
    name='志愿者参与活动和累计时长';
    const people=volunteers(db,query);
    const numbered=new Set(people.filter(v=>v.number).map(v=>v.number));
    const unnumbered=new Set(people.filter(v=>v.hourId).map(v=>v.hourId));
    sheets=[{name:'累计时长',textColumns:[0],rows:[['志愿者编号','志愿者姓名','已审核项目数','已审核参与人次','已审核志愿时长（小时）','待核对姓名','记录类型'],
      ...people.map(v=>[v.number,v.name,v.projectCount,v.visits,v.hours,v.mismatches.join('、'),v.hourId?'未填编号 · '+hourStates[v.status]:'编号档案'])]},
      hourSheet(listHours(db,null,{...query,q:'',status:'approved'}).filter(r=>numbered.has(r.volunteer_number)||unnumbered.has(r.id)),'参与活动明细')];
  } else if(type==='stats') {
    name='志愿服务统计';
    const stat=statistics(db,scope,query);
    sheets=[{name:'统计口径',rows:[['口径','项目数','参与人次','有编号去重人数','无编号人次','服务时长（小时）'],[stat.status==='pending'?'待审核':'审核通过',stat.projectCount,stat.visits,stat.people,stat.unnumbered,stat.hours]]},
      ...[['部门统计',stat.department],['项目统计',stat.project],['月度统计',stat.months],['年度统计',stat.years]].map(([name,list])=>({name,rows:[['名称','参与人次','有编号去重人数','无编号人次','时长（小时）','项目数'],...list.map(v=>[v.label,v.visits,v.people,v.unnumbered,v.hours,v.projectCount])]}))];
  } else {
    requireThat(['projects','beijing','package'].includes(type),'未知导出类型',404);
    requireThat(type==='projects'||scope===null,'无权导出申报资料',403);
    let projects;
    if(query.project) projects=[getProject(db,Number(query.project),scope)];
    else projects=listProjects(db,scope,query).map(p=>getProject(db,p.id,scope));
    name=type==='projects'?'志愿服务项目汇总':'志愿北京项目申报信息';
    sheets=projectBook(projects);
    if(type!=='projects'&&projects.length===1) {
      const project=projects[0], fields=beijingFields(project);
      const positions=project.positions.flatMap(j=>[
        ['岗位 '+j.seq+' · 排序',j.seq],['岗位名称',j.name],['岗位人数',j.headcount],
        ['岗位描述',j.description],['年龄范围',j.age_min+'–'+j.age_max+' 岁']
      ]);
      sheets[1]={name:'申报信息表',rows:[['字段','内容'],['基本信息',''],...fields.slice(0,-1),
        ['岗位信息',''],...positions,['培训信息',''],fields.at(-1)]};
      if(query.project&&query.volunteers!=='0') sheets.push(projectVolunteerSheet(db,project.id,'志愿者信息'));
      name=projects[0].number+'-'+name;
    }
    if(type==='package') {
      requireThat(projects.length===1,'请选择单个项目');
      const data=packageProject(db,projects[0],sheets);
      audit(db,user,'导出','export',type,null,{query,scope,filename:name+'.zip'});
      return {name:name+'.zip',mime:'application/zip',data};
    }
  }
  const data=workbook(sheets);
  audit(db,user,'导出','export',type,null,{query,scope,filename:name+'.xlsx'});
  return {name:name+'.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',data};
}
