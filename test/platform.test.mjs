import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {brotliDecompressSync,deflateSync,gunzipSync,inflateRawSync} from 'node:zlib';
import {request as httpRequest} from 'node:http';
import {openDatabase,ADMIN,checkPassword} from '../db.mjs';
import {makeServer} from '../server.mjs';
import {writeAccount} from '../accounts.mjs';
import {importHeaders,importWorkbook,workbook,zip} from '../xlsx.mjs';

const root=mkdtempSync(join(tmpdir(),'pku-platform-test-'));
const dbFile=join(root,'platform.sqlite');
const db=openDatabase(dbFile);
const password='unique-test-password-123';
const context={origin:'',secure:false,db};
const init=(department,username)=>writeAccount(db,null,department,{username,display_name:username,initialPassword:password},department===ADMIN);
init(ADMIN,'admin-test');
init(1,'dept-one');
init(2,'dept-two');
db.prepare('UPDATE users SET must_change=1 WHERE department_id IN (1,?)').run(ADMIN);
const server=makeServer(context);
const socketPath=process.platform==='win32'?'\\\\.\\pipe\\pku-platform-test-'+process.pid:join(root,'http.sock');
server.listen(socketPath);
await once(server,'listening');
async function fetchJSON(path,{method='GET',body,session,csrf=true,headers={},raw}={}) {
  if(session?.cookie) headers.Cookie=session.cookie;
  if(session?.csrf&&csrf) headers['X-CSRF-Token']=session.csrf;
  const payload=body===undefined?raw:JSON.stringify(body);
  if(body!==undefined) headers['Content-Type']='application/json';
  if(payload!==undefined) headers['Content-Length']=Buffer.byteLength(payload);
  return new Promise((resolve,reject)=>{
    const req=httpRequest({socketPath,path,method,headers},res=>{
      const chunks=[];
      res.on('data',chunk=>chunks.push(chunk));
      res.on('error',reject);
      res.on('end',()=>{
        try {
          const content=Buffer.concat(chunks);
          const headers={get:key=>Array.isArray(res.headers[key])?res.headers[key][0]:res.headers[key]};
          const result=headers.get('content-type')?.includes('json')?JSON.parse(content.toString('utf8')):content;
          resolve({status:res.statusCode,headers,result});
        } catch(error){reject(error);}
      });
    });
    req.on('error',reject);
    req.end(payload);
  });
}
const request=(path,session,method='GET',body)=>fetchJSON('/api/'+path,{session,method,body});
function expect(res,status=200) {
  assert.equal(res.status,status,JSON.stringify(res.result));
  return res.result;
}
test('原字标随应用提供且静态资源支持压缩、缓存复用',async()=>{
  const logo=await fetchJSON('/wordmark.png');
  assert.equal(logo.headers.get('content-type'),'image/png');
  assert.equal(expect(logo).readUInt32BE(16),659);
  const asset=await fetchJSON('/app.mjs',{headers:{'Accept-Encoding':'br'}});
  assert.equal(asset.headers.get('content-encoding'),'br');
  assert.match(brotliDecompressSync(expect(asset)).toString(),/login-wordmark/);
  const cached=await fetchJSON('/app.mjs',{headers:{'If-None-Match':asset.headers.get('etag')}});
  assert.equal(cached.status,304);
  assert.equal(cached.result.length,0);
  const html=expect(await fetchJSON('/login')).toString();
  const script=html.match(/src="(\/app\.mjs\?v=[a-f0-9]+)"/)[1];
  assert.match(html,/<template id="platform-boot">\{"user":null,"context":null\}<\/template>/);
  const gzip=await fetchJSON(script,{headers:{'Accept-Encoding':'br;q=0, gzip'}});
  assert.match(gzip.headers.get('cache-control'),/immutable/);
  assert.equal(gzip.headers.get('content-encoding'),'gzip');
  assert.match(gunzipSync(expect(gzip)).toString(),/login-wordmark/);
});
async function login(username,newPassword,change=true) {
  const response=await request('login',null,'POST',{username,password:change?password:newPassword});
  const user=expect(response);
  const session={cookie:response.headers.get('set-cookie').split(';',1)[0],csrf:user.csrf};
  assert.equal(user.must_change,change);
  if(!change) return session;
  expect(await request('business/dashboard',session),403);
  expect(await request('business/export/projects',session),403);
  expect(await request('business/projects',session,'POST',{}),403);
  const restricted=await fetchJSON(user.admin?'/choose':'/business',{session});
  assert.equal(restricted.status,302);
  assert.equal(restricted.headers.get('location'),'/account');
  expect(await fetchJSON('/account',{session}));
  assert.equal(expect(await request('me',session)).must_change,true);
  expect(await request('password',session,'POST',{oldPassword:password,password:newPassword}));
  expect(await request('me',session),401);
  return login(username,newPassword,false);
}
const isImage=(width=300,height=300)=>{
  const crc=(data)=>{
    let value=0xffffffff;
    for(const x of data) {
      value^=x;
      for(let i=0;i<8;i++) value=value&1?0xedb88320^(value>>>1):value>>>1;
    }
    return (value^0xffffffff)>>>0;
  };
  const chunk=(tag,data)=>{
    const prefix=Buffer.alloc(8),suffix=Buffer.alloc(4);
    prefix.writeUInt32BE(data.length);prefix.write(tag,4);
    suffix.writeUInt32BE(crc(Buffer.concat([prefix.subarray(4),data])));
    return Buffer.concat([prefix,data,suffix]);
  };
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.alloc((width*3+1)*height))),chunk('IEND',Buffer.alloc(0))]);
};
async function poster(user,mode='business',width=300,status=201) {
  const response=await fetchJSON('/api/'+mode+'/media?kind=poster',{method:'POST',session:user,raw:isImage(width),headers:{'X-Filename':'poster.png'}});
  return expect(response,status).id;
}
const options={audience:['测试服务对象'],category:['测试服务类别'],checkRule:['测试打卡规则'],recruitment:['测试招募范围'],support:['测试志愿者保障']};
function project(name,poster,status='approved',department_id=2) {
  return {name,poster,status,department_id,fields:{
    ...options,region:'北京-北京',location:'测试地址',serviceMode:'dates',
    days:[{date:'2026-12-03',start:'09:00',end:'17:00'},{date:'2026-12-05',start:'09:00',end:'17:00'}],
    registrationStart:'2026-12-01T09:00',registrationEnd:'2026-12-03T08:30',description:'测试业务流程与项目申报表中的服务内容。'.repeat(4),training:false},
    positions:[{name:'测试岗位',headcount:8,description:'协助现场服务',age_min:16,age_max:80}]};
}
const record=(id,num='00001234',hours='2.5',date='2026-12-03',name='甲志愿者')=>({project_id:id,activity_date:date,volunteer_name:name,volunteer_number:num,hours});
const ttl=()=>({timeout:15000});

test('账号、项目、审核、批量时长、统计与导出端到端',ttl(),async()=>{
  assert.equal(db.prepare('SELECT count(*) AS n FROM departments').get().n,13);
  const stored=db.prepare("SELECT password_hash FROM users WHERE username='admin-test'").get().password_hash;
  assert.notEqual(stored,password);assert.equal(checkPassword(password,stored),true);
  const admin=await login('admin-test','admin-new-password-123');
  const one=await login('dept-one','Eight123');
  const two=await login('dept-two','two-new-password-12345');
  assert.equal(expect(await request('me',admin)).admin,true);
  assert.equal(expect(await request('me',one)).admin,false);
  expect(await request('admin/accounts',admin));
  expect(await request('business/dashboard',one));
  assert.equal((await fetchJSON('/admin',{session:one})).status,403);
  assert.equal((await fetchJSON('/admin',{session:admin})).status,200);
  assert.equal((await fetchJSON('/business/projects',{session:one})).status,200);
  const projectForm=await fetchJSON('/business/projects/new',{session:one});
  const projectHtml=expect(projectForm).toString();
  assert.equal(projectForm.headers.get('cache-control'),'no-store');
  assert.match(projectHtml,/rel="modulepreload" href="\/regions\.mjs\?v=/);
  const initial=JSON.parse(projectHtml.match(/<template id="platform-boot">([^<]+)<\/template>/)[1]);
  assert.equal(initial.user.csrf,one.csrf);
  assert.deepEqual(initial.context.departments.map(d=>d.id),[1]);
  assert.equal(initial.context.projectDefaults.region,'北京-北京');
  expect(await request('admin/projects',one),403);
  expect(await request('admin/export/volunteers',one),403);
  expect(await request('business/export/volunteers',one),403);
  expect(await fetchJSON('/api/admin/settings',{session:admin,csrf:false,method:'PUT',body:{options}}),403);
  expect(await fetchJSON('/api/admin/settings',{session:admin,method:'PUT',body:{options},headers:{Origin:'https://untrusted.example'}}),403);
  expect(await request('admin/settings',admin,'PUT',{options,addresses:[{region:'海淀区',location:'测试地址'}]}));
  const newAccount=expect(await request('admin/accounts/3',admin,'PUT',{username:'dept-three',display_name:'第三部门'}));
  assert.ok(newAccount.temporary.length>=12);
  expect(await request('admin/accounts/3',admin,'PUT',{active:false}));
  expect(await request('login',null,'POST',{username:'dept-three',password:newAccount.temporary}),401);
  const accountReset=expect(await request('admin/accounts/3',admin,'PUT',{active:true,reset:true}));
  expect(await request('login',null,'POST',{username:'dept-three',password:newAccount.temporary}),401);
  const temporarySession=await request('login',null,'POST',{username:'dept-three',password:accountReset.temporary});
  const resetUser=expect(temporarySession);
  assert.equal(resetUser.must_change,true);
  const resetSession={cookie:temporarySession.headers.get('set-cookie').split(';',1)[0],csrf:resetUser.csrf};
  expect(await request('business/dashboard',resetSession),403);
  expect(await request('logout',resetSession,'POST',{}));
  expect(await request('me',resetSession),401);
  await poster(one,'business',301,400);
  const onePoster=await poster(one);
  const p=project('部门提交项目',onePoster);
  expect(await request('business/projects',one,'POST',{...p,submit:true,fields:{...p.fields,registrationEnd:'2026-12-06T08:00'}}),400);
  expect(await request('business/projects',one,'POST',{...p,submit:true,fields:{...p.fields,serviceMode:'range',rangeStart:'2026-12-01T08:00',rangeEnd:'2027-01-01T17:00'}}),400);
  expect(await request('business/projects',one,'POST',{...p,submit:true,positions:Array.from({length:11},()=>p.positions[0])}),400);
  const draft=expect(await request('business/projects',one,'POST',p),201);
  assert.equal(draft.status,'draft');
  const created=expect(await request('business/projects/'+draft.id,one,'PUT',{...p,version:draft.version,submit:true}));
  assert.equal(created.department_id,1);assert.equal(created.status,'pending');assert.equal(created.history[0].to_status,'pending');
  expect(await request('business/projects/'+created.id,two),404);
  expect(await request('business/projects/'+created.id,two,'PUT',{...p,version:created.version}),404);
  expect(await fetchJSON('/api/business/media/'+onePoster,{session:two}),404);
  expect(await request('business/export/projects?project='+created.id,two),404);
  const notFound=expect(await request('business/projects?department=1',two));
  assert.equal(notFound.total,0);
  expect(await request('business/projects',one,'POST',{...p,submit:true}),409);
  const pending=expect(await request('admin/projects?status=pending',admin));
  assert.equal(pending.total,1);
  expect(await request('admin/projects/batch',admin,'POST',{items:[created],status:'returned'}));
  const returned=expect(await request('business/projects/'+created.id,one));
  assert.equal(returned.history[0].note,'');
  const submitted=expect(await request('business/projects/'+created.id,one,'PUT',{...p,version:returned.version,submit:true}));
  expect(await request('admin/projects/batch',admin,'POST',{items:[submitted],status:'approved'}));
  const adminPoster=await poster(admin,'admin');
  const p2=expect(await request('admin/projects',admin,'POST',project('管理员新增其他部门项目',adminPoster)),201);
  assert.equal(p2.status,'approved');
  expect(await request('admin/projects',admin,'POST',project('旧外部状态已取消',adminPoster,'beijing_pending',9)),400);
  const defaults=expect(await request('admin/context',admin));
  assert.equal(defaults.departments[8].group_name,'青年志愿者协会');
  assert.equal(defaults.departments[9].group_name,'研究生会');
  const p3=expect(await request('admin/projects',admin,'POST',{name:'管理员为青协新增',status:'approved',department_id:9,
    fields:{rangeStart:'2026-12-01T09:00',rangeEnd:'2026-12-01T14:00',description:'测试业务流程与项目申报表中的服务内容。'.repeat(4),
      category:['无效类别'],checkRule:['无效规则']}}),201);
  assert.equal(p3.department_id,9);
  assert.equal(p3.poster,'');
  assert.equal(p3.fields.registrationEnd,'');
  for(const [key,value] of Object.entries(defaults.projectDefaults)) assert.deepEqual(p3.fields[key],value);
  assert.equal(Object.hasOwn(p3,'contact'),false);
  assert.deepEqual(expect(await request('business/projects/choices',one)).map(([id])=>id),[created.id]);
  assert.deepEqual(expect(await request('business/projects/choices',two)).map(([id])=>id),[p2.id]);
  assert.deepEqual(expect(await request('admin/projects/choices',admin)).map(([id])=>id),[p3.id,p2.id,created.id]);
  const searchProjects=(session,mode,search)=>request(mode+'/projects/choices?search=1&'+new URLSearchParams(search),session);
  assert.deepEqual(expect(await searchProjects(one,'business',{q:created.number})).items.map(r=>r.id),[created.id]);
  assert.equal(expect(await searchProjects(two,'business',{lookup:created.id})).total,0);
  assert.deepEqual(expect(await searchProjects(admin,'admin',{q:'为青协'})).items.map(r=>r.id),[p3.id]);
  const approved=expect(await request('admin/projects/'+created.id,admin));
  const renamed=expect(await request('admin/projects/'+approved.id,admin,'PUT',{...approved,name:'管理员修改其他部门项目'}));
  expect(await request('admin/projects/'+approved.id,admin,'PUT',approved),409);
  assert.equal(renamed.name,'管理员修改其他部门项目');
  const discard=expect(await request('admin/projects',admin,'POST',{name:'可删除草稿',department_id:12}),201);
  expect(await request('admin/projects/'+discard.id,admin,'DELETE',{version:discard.version}));
  expect(await request('admin/projects/'+discard.id,admin),404);
  assert.equal(db.prepare('SELECT count(*) n FROM projects WHERE id=?').get(discard.id).n,0);

  const valid=record(renamed.id), duplicate=record(renamed.id);
  const preview=expect(await request('business/hours/preview',one,'POST',{rows:[valid,duplicate,record(renamed.id,'00004444','2','2026-12-04'),
    record(p2.id),record(renamed.id,'***'),record(renamed.id,'00004445','-1'),record(renamed.id,'00004446','25')]}));
  assert.ok(preview[0].value);assert.ok(preview.slice(1).every(r=>r.error));
  assert.equal(expect(await request('business/hours/preview',one,'POST',{rows:[record(renamed.id,'00004446','9')]}))[0].value.hours,9);
  assert.deepEqual(expect(await request('business/hours',one,'POST',{rows:[valid,record(renamed.id,'00009999','1.25')],status:'pending'}),201).ids.length,2);
  const hours=expect(await request('admin/hours?status=pending',admin));
  assert.equal(hours.total,2);
  const draftHours=expect(await request('business/hours',one,'POST',{rows:[record(renamed.id,'00005555','0')],status:'draft'}),201);
  const firstDraft=expect(await request('business/hours/'+draftHours.ids[0],one));
  expect(await request('business/hours/batch',one,'POST',{items:[firstDraft],status:'pending'}));
  const pendingDraft=expect(await request('admin/hours/'+firstDraft.id,admin));
  expect(await request('admin/hours/batch',admin,'POST',{items:[pendingDraft],status:'returned'}));
  const returnedHour=expect(await request('business/hours/'+firstDraft.id,one));
  assert.equal(returnedHour.history[0].note,'');
  expect(await request('business/hours/batch',one,'POST',{items:[returnedHour],status:'pending'}));
  expect(await request('business/hours/'+hours.items[0].id,two),404);
  expect(await request('admin/hours/batch',one,'POST',{items:hours.items,status:'approved'}),403);
  assert.equal(expect(await request('admin/stats',admin)).hours,0);
  assert.equal(expect(await request('admin/stats?status=pending',admin)).hours,3.75);
  expect(await request('admin/hours/batch',admin,'POST',{items:hours.items,status:'approved'}));
  const second=expect(await request('business/hours',two,'POST',{rows:[record(p2.id,'00001234','3','2026-12-05','甲志愿')],status:'pending'}),201);
  const other=expect(await request('admin/hours/'+second.ids[0],admin));
  assert.equal(other.name_mismatch,true);
  expect(await request('admin/hours/batch',admin,'POST',{items:[other],status:'approved',note:'同编号核对'}));
  let stats=expect(await request('admin/stats',admin));
  assert.deepEqual([stats.hours,stats.visits,stats.people],[6.75,3,2]);
  assert.equal(Object.hasOwn(stats,'ranking'),false);
  const pagedStats=expect(await request('admin/stats?paged=1&projectPage=1',admin));
  assert.deepEqual(pagedStats.project.items,stats.project);
  assert.equal(pagedStats.project.total,stats.project.length);
  assert.equal(pagedStats.department.reduce((sum,d)=>sum+d.hours,0),stats.hours);
  const statsFile=expect(await request('admin/export/stats',admin));
  assert.equal(statsFile.includes(Buffer.from('xl/worksheets/sheet6.xml')),false);
  const personal=expect(await request('admin/volunteers/00001234',admin));
  assert.equal(personal.person.hours,5.5);assert.equal(personal.records.total,2);
  const adjusted=expect(await request('admin/hours/'+other.id,admin));
  expect(await request('admin/hours/'+other.id,admin,'PUT',{...adjusted,hours:4}));
  expect(await request('admin/hours/'+other.id,admin,'DELETE',{version:adjusted.version}),409);
  const adjustedNew=expect(await request('admin/hours/'+other.id,admin));
  assert.equal(adjustedNew.hours,4);
  expect(await request('admin/hours/'+other.id,admin,'DELETE',{version:adjustedNew.version}));
  assert.equal(expect(await request('admin/stats',admin)).hours,3.75);
  const moved=expect(await request('admin/projects/'+created.id,admin,'PUT',{...renamed,department_id:2}));
  assert.equal(moved.department_id,2);
  expect(await request('business/projects/'+created.id,one),404);
  expect(await fetchJSON('/api/business/media/'+onePoster,{session:one}),404);
  expect(await fetchJSON('/api/business/media/'+onePoster,{session:two}));
  assert.equal(expect(await request('business/stats',one)).hours,0);
  assert.equal(expect(await request('business/stats',two)).hours,3.75);
  const archive=expect(await request('admin/projects/'+moved.id,admin,'DELETE',{version:moved.version}));
  assert.equal(archive.archived,true);assert.equal(archive.related,3);
  const preserved=expect(await request('admin/projects/'+moved.id,admin));
  assert.equal(preserved.status,'archived');assert.equal(preserved.linkedHours,3);
  assert.deepEqual(expect(await request('business/projects/choices',two)).map(([id])=>id),[p2.id]);
  assert.deepEqual(expect(await request('business/projects/choices?archived=1',two)).map(([id])=>id),[p2.id,moved.id]);
  stats=expect(await request('admin/stats?year=2026&month=12',admin));
  assert.equal(stats.hours,3.75);assert.equal(stats.months[0].id,'2026-12');
  const note=expect(await request('admin/beijing/'+p2.id,admin));
  assert.equal(note.fields[0][0],'活动名称');
  assert.equal(note.fields.some(([label])=>/联系人|自动.*打卡|预计最长/.test(label)),false);
  const exports=['projects','hours','stats','volunteers','template','beijing?project='+p2.id,'package?project='+p2.id];
  for(const name of exports) {
    const response=await request('admin/export/'+name,admin);
    assert.equal(response.status,200);
    assert.equal(Buffer.from(response.result).readUInt32LE(),0x04034b50);
    assert.match(response.headers.get('content-disposition'),/attachment/);
  }
  const xlsx=workbook([{name:'时长录入',textColumns:[3],rows:[importHeaders,[p2.number,'2026-12-03','乙志愿者','00000001',2]]}]);
  const imported=expect(await fetchJSON('/api/admin/hours/import',{session:admin,method:'POST',raw:xlsx}));
  assert.equal(imported[0].value.volunteer_number,'00000001');
  const persisted=expect(await request('admin/hours',admin,'POST',{rows:[imported[0].value],status:'approved'}),201);
  assert.equal(persisted.ids.length,1);
  const logs=expect(await request('admin/logs?entity=hour',admin));
  assert.ok(logs.total>=9);
  const detail=expect(await request('admin/logs/'+logs.items.find(r=>r.action==='删除').id,admin));
  assert.equal(JSON.parse(detail.before_json).hours,4);
  assert.ok(JSON.parse(detail.after_json).deleted_at);
  const beforeAnonymous=expect(await request('admin/stats',admin));
  const withoutNumber=workbook([{name:'时长录入',rows:[importHeaders.filter((_,i)=>i!==3),[p2.number,'2026-12-03','无编号测试',1.5]]}]);
  const unnumbered=expect(await fetchJSON('/api/business/hours/import',{session:two,method:'POST',raw:withoutNumber}))[0].value;
  assert.equal(unnumbered.volunteer_number,null);
  const savedAnonymous=expect(await request('business/hours',two,'POST',{rows:[unnumbered],status:'pending'}),201);
  const anonymousId=savedAnonymous.ids[0];
  const volunteerQuery='admin/volunteers?'+new URLSearchParams({project:p2.id,q:'无编号测试'});
  const pendingVolunteer=expect(await request(volunteerQuery,admin)).items[0];
  assert.deepEqual([pendingVolunteer.hourId,pendingVolunteer.number,pendingVolunteer.status,pendingVolunteer.hours],[anonymousId,null,'pending',0]);
  assert.equal(expect(await request(volunteerQuery+'&from=2026-12-04',admin)).total,0);
  const anonymous=expect(await request('admin/hours/'+anonymousId,admin));
  expect(await request('admin/hours/batch',admin,'POST',{items:[anonymous],status:'approved'}));
  const approvedVolunteer=expect(await request(volunteerQuery,admin)).items[0];
  assert.deepEqual([approvedVolunteer.hourId,approvedVolunteer.status,approvedVolunteer.hours],[anonymousId,'approved',1.5]);
  const afterAnonymous=expect(await request('admin/stats',admin));
  assert.equal(afterAnonymous.visits,beforeAnonymous.visits+1);
  assert.equal(afterAnonymous.hours,beforeAnonymous.hours+1.5);
  assert.equal(afterAnonymous.people,beforeAnonymous.people);
  assert.equal(afterAnonymous.unnumbered,1);
  assert.equal(Object.hasOwn(afterAnonymous,'ranking'),false);
  assert.equal(expect(await request('admin/dashboard',admin)).unnumbered,1);
  assert.equal(expect(await request('admin/hours/'+anonymousId,admin)).name_mismatch,false);
  expect(await request('admin/hours',admin,'POST',{rows:[unnumbered],status:'approved'}),400);
  const projectDetail=expect(await request('admin/projects/'+p2.id+'?hours=1',admin));
  assert.deepEqual([projectDetail.hourSummary.hours,projectDetail.hourSummary.approved,projectDetail.hourSummary.records.total],[3.5,2,2]);
  assert.deepEqual(projectDetail.hourSummary.records.items.map(r=>r.volunteer_number),[null,'00000001']);
  assert.equal(Object.hasOwn(expect(await request('business/projects/'+p2.id+'?hours=1',two)),'hourSummary'),false);
  const exportPath='export/project-hours?project='+p2.id;
  expect(await request('business/'+exportPath,two),403);
  expect(await request('admin/export/project-hours',admin),400);
  const projectFile=expect(await request('admin/'+exportPath,admin));
  const start=30+projectFile.readUInt16LE(26)+projectFile.readUInt16LE(28);
  assert.equal(projectFile.toString('utf8',30,30+projectFile.readUInt16LE(26)),'xl/worksheets/sheet1.xml');
  const projectBook=inflateRawSync(projectFile.subarray(start,start+projectFile.readUInt32LE(18))).toString('utf8');
  assert.match(projectBook,/志愿者姓名/);
  assert.match(projectBook,/00000001/);
  assert.doesNotMatch(projectBook,/00009999/);
  const anonymousSecond=expect(await request('business/hours',two,'POST',{
    rows:[{...unnumbered,activity_date:'2026-12-05'}],status:'pending'
  }),201);
  const sameName=expect(await request(volunteerQuery,admin)).items;
  assert.deepEqual(sameName.map(r=>r.hourId),[anonymousSecond.ids[0],anonymousId]);

  const pendingProject=expect(await request('business/projects',two,'POST',{...project('预填转审核测试'),submit:true}),201);
  const draftPath='business/projects/'+pendingProject.id+'/prefill';
  expect(await request(draftPath,one),404);
  assert.deepEqual(expect(await request(draftPath,two)).rows,[]);
  const prefillRows=[record(pendingProject.id,'00004567',2,'2026-12-03','预填测试甲'),
    record(pendingProject.id,'',1.5,'2026-12-05','预填测试乙')];
  expect(await request(draftPath,two,'PUT',{version:pendingProject.version,
    rows:[{...prefillRows[0],activity_date:'2026-12-04'}]}),400);
  expect(await request(draftPath,two,'PUT',{version:pendingProject.version,rows:[prefillRows[0],prefillRows[0]]}),400);
  const prefill=expect(await request(draftPath,two,'PUT',{version:pendingProject.version,rows:prefillRows}));
  assert.equal(prefill.count,2);
  assert.equal(expect(await request('admin/hours?project='+pendingProject.id,admin)).total,0);
  assert.equal(expect(await request('admin/projects/'+pendingProject.id,admin)).prefillCount,2);
  const reviewProject=(status,version)=>request('admin/projects/batch',admin,'POST',{status,items:[{id:pendingProject.id,version}]});
  expect(await reviewProject('approved',pendingProject.version),409);
  expect(await reviewProject('returned',prefill.version));
  const returnedPrefill=expect(await request(draftPath,two));
  assert.deepEqual(returnedPrefill.rows.map(row=>row.volunteer_number),['00004567',null]);
  expect(await request('business/projects/batch',two,'POST',{status:'pending',items:[returnedPrefill]}));
  const resubmitted=expect(await request(draftPath,two));
  expect(await reviewProject('approved',resubmitted.version));
  expect(await reviewProject('approved',resubmitted.version),409);
  expect(await request(draftPath,two,'PUT',{version:resubmitted.version+1,rows:[]}),409);
  const stagedProject=expect(await request('admin/projects/'+pendingProject.id+'?hours=1',admin));
  assert.deepEqual([stagedProject.prefillCount,stagedProject.hourSummary.hours,stagedProject.hourSummary.records.total],[0,0,2]);
  const previewPath='admin/beijing/'+pendingProject.id;
  const beijing=expect(await request(previewPath,admin));
  assert.deepEqual(beijing.volunteerRecords.items.map(row=>[row.volunteer_number,row.status]),[[null,'pending'],['00004567','pending']]);
  assert.equal(expect(await request(previewPath+'?volunteers=0',admin)).volunteerRecords,null);
  assert.equal(expect(await request('admin/hours?project='+pendingProject.id+'&status=approved',admin)).total,0);
  const pendingRecords=expect(await request('admin/hours?project='+pendingProject.id+'&status=pending',admin));
  expect(await request('admin/hours/batch',admin,'POST',{status:'approved',items:pendingRecords.items}));
  assert.equal(expect(await request('admin/projects/'+pendingProject.id+'?hours=1',admin)).hourSummary.hours,3.5);
  const zipEntries=buffer=>{
    const entries=new Map();
    for(let at=0;buffer.readUInt32LE(at)===0x04034b50;) {
      const bytes=buffer.readUInt32LE(at+18), nameEnd=at+30+buffer.readUInt16LE(at+26);
      const start=nameEnd+buffer.readUInt16LE(at+28), data=buffer.subarray(start,start+bytes);
      entries.set(buffer.toString('utf8',at+30,nameEnd),buffer.readUInt16LE(at+8)===8?inflateRawSync(data):data);
      at=start+bytes;
    }
    return entries;
  };
  for(const format of ['beijing','package']) {
    const endpoint='admin/export/'+format+'?project='+pendingProject.id;
    const sheets=async suffix=>{
      const data=expect(await request(endpoint+suffix,admin));
      return zipEntries(format==='package'?zipEntries(data).get('项目申报信息.xlsx'):data);
    };
    const included=await sheets('');
    assert.match(included.get('xl/workbook.xml').toString(),/志愿者信息/);
    assert.match(included.get('xl/worksheets/sheet4.xml').toString(),/00004567/);
    const omitted=await sheets('&volunteers=0');
    assert.doesNotMatch(omitted.get('xl/workbook.xml').toString(),/志愿者信息/);
    assert.equal(omitted.has('xl/worksheets/sheet4.xml'),false);
  }
  const noPrefill=expect(await request('business/projects',two,'POST',{...project('不预填直接审批测试'),submit:true}),201);
  expect(await request('admin/projects/batch',admin,'POST',{status:'approved',items:[noPrefill]}));
  assert.equal(expect(await request('admin/hours?project='+noPrefill.id,admin)).total,0);
  const incomplete=project('预填提交时检查项目必填字段');
  incomplete.fields.description='待补充';
  expect(await request('business/projects',two,'POST',{...incomplete,prepareSubmission:true}),400);
  const unfinished=expect(await request('business/projects',two,'POST',incomplete),201);
  const unfinishedPrefill='business/projects/'+unfinished.id+'/prefill';
  expect(await request(unfinishedPrefill,two,'PUT',{
    version:unfinished.version,rows:[record(unfinished.id)],submit:true
  }),400);
  const unchanged=expect(await request(unfinishedPrefill,two));
  assert.deepEqual([unchanged.status,unchanged.version,unchanged.rows],['draft',unfinished.version,[]]);
  const draftForPrefill=expect(await request('business/projects',two,'POST',{
    ...project('先预填再提交审核测试'),prepareSubmission:true
  }),201);
  assert.equal(draftForPrefill.status,'draft');
  const prefillSubmitPath='business/projects/'+draftForPrefill.id+'/prefill';
  expect(await request(prefillSubmitPath,two,'PUT',{version:draftForPrefill.version,rows:[],submit:true}),400);
  const savedAndSubmitted=expect(await request(prefillSubmitPath,two,'PUT',{
    version:draftForPrefill.version,rows:[record(draftForPrefill.id)],submit:true
  }));
  const awaitingReview=expect(await request('admin/projects/'+draftForPrefill.id,admin));
  assert.equal(awaitingReview.status,'pending');
  assert.equal(awaitingReview.version,savedAndSubmitted.version);
  assert.equal(awaitingReview.prefillCount,1);
  assert.ok(awaitingReview.submitted_at);
  assert.equal(expect(await request('admin/hours?project='+draftForPrefill.id,admin)).total,0);
  expect(await request(prefillSubmitPath,two,'PUT',{
    version:awaitingReview.version,rows:[],submit:true
  }),409);
  expect(await request('admin/projects/batch',admin,'POST',{status:'approved',items:[awaitingReview]}));
  const queuedHours=expect(await request('admin/hours?project='+draftForPrefill.id,admin)).items;
  assert.deepEqual(queuedHours.map(item=>item.status),['pending']);
  expect(await request('logout',admin,'POST',{}));
  expect(await request('admin/dashboard',admin),401);
});

test('工作簿保护编号和普通文本，兼容共享字符串与日期数值',()=>{
  const book=workbook([{name:'导入',textColumns:[3],rows:[importHeaders,['测试 & 活动','2026-12-03','=甲','00000009',1.75],
    ['活动','2026-12-05','乙','00000200',0]]}]);
  const [first,second]=importWorkbook(book);
  assert.equal(first.volunteer_number,'00000009');
  assert.equal(first.volunteer_name,'=甲');
  assert.equal(first.project,'测试 & 活动');
  assert.equal(second.hours,'0');
  const numeric=workbook([{name:'导入',rows:[importHeaders,['活动',46359,'乙',1234,2]]}]);
  assert.match(importWorkbook(numeric)[0].import_error,/须为 Excel 文本/);
  assert.throws(()=>importWorkbook(Buffer.from('not xlsx')),/xlsx|读取/);
  const rows='<worksheet><sheetData><row r="1">'+importHeaders.map((_,i)=>'<c r="'+String.fromCharCode(65+i)+'1" t="s"><v>'+i+'</v></c>').join('')+
    '</row><row r="2"><c r="A2" t="s"><v>5</v></c><c r="B2" s="1"><v>46359</v></c><c r="C2" t="s"><v>6</v></c>'+
    '<c r="D2" t="s"><v>7</v></c><c r="E2"><v>1.5</v></c></row></sheetData></worksheet>';
  const shared=zip({'xl/workbook.xml':'<workbook><sheets><sheet name="Sheet" r:id="rId7"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId7" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':rows,'xl/sharedStrings.xml':'<sst>'+[...importHeaders,'项目名称','测试人员','00123'].map(s=>'<si><t>'+s+'</t></si>').join('')+'</sst>'});
  assert.equal(importWorkbook(shared)[0].volunteer_number,'00123');
  assert.equal(importWorkbook(shared)[0].activity_date,new Date(Date.UTC(1899,11,30)+46359*86400000).toISOString().slice(0,10));
});

test('第二个青协管理员经首次改密进入后台，部门账号列表仍以原账号为准',async()=>{
  const created=spawnSync(process.execPath,['manage.mjs','add-admin','extra-admin-test','--password-stdin'],{
    cwd:new URL('..',import.meta.url),env:{...process.env,VOL_DB:dbFile},input:password+'\n',encoding:'utf8',windowsHide:true
  });
  assert.equal(created.status,0,created.stderr);
  const secondary=await login('extra-admin-test','secondary-admin-permanent-123');
  const me=expect(await request('me',secondary));
  assert.equal(me.admin,true);
  assert.equal(me.department_id,ADMIN);
  expect(await request('admin/dashboard',secondary));
  const original=db.prepare('SELECT id,username FROM users WHERE department_id=? ORDER BY id LIMIT 1').get(ADMIN);
  assert.notEqual(original.username,me.username);
  const departments=expect(await request('admin/accounts',secondary));
  assert.equal(departments.items.filter(row=>row.id===ADMIN).length,1);
  assert.ok(departments.items.some(row=>row.user_id===original.id));
});

test.after(async()=>{
  const copy=join(root,'backup.sqlite'), restored=join(root,'restored','platform.sqlite');
  const run=(command,file,path)=>spawnSync(process.execPath,['manage.mjs',command,file],{cwd:new URL('..',import.meta.url),encoding:'utf8',
    env:{...process.env,VOL_DB:path}});
  try {
    const backup=run('backup',copy,dbFile);
    assert.equal(backup.status,0,backup.stderr);assert.ok(existsSync(copy));
    const recovery=run('restore',copy,restored);
    assert.equal(recovery.status,0,recovery.stderr);assert.ok(existsSync(restored));
    const check=openDatabase(restored);
    assert.equal(check.prepare('SELECT count(*) AS n FROM hours').get().n,db.prepare('SELECT count(*) AS n FROM hours').get().n);
    assert.equal(check.prepare('SELECT count(*) AS n FROM media').get().n,db.prepare('SELECT count(*) AS n FROM media').get().n);
    assert.equal(check.prepare('SELECT count(*) AS n FROM sessions').get().n,0);
    check.close();
  } finally {
    await new Promise(resolve=>server.close(resolve));db.close();
    rmSync(root,{recursive:true,force:true});
  }
});
