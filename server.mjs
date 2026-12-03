import {createServer} from 'node:http';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {brotliCompressSync,constants,gzipSync} from 'node:zlib';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {ADMIN,audit,checkLoginPassword,openDatabase,projectDefaults,settings,tokenHash,transaction} from './db.mjs';
import {Problem,requireThat,clean,dateOK,listProjects,projectOptions,searchProjects,getProject,projectHourSummary,writeProject,archiveOrDeleteProject,listHours,getHour,editHour,
  getProjectPrefill,saveProjectPrefill,prefillCount,projectVolunteerRecords,
  deleteHour,addHours,previewHours,batch,uploadImage} from './business.mjs';
import {accounts,changePassword,editSettings,writeAccount} from './accounts.mjs';
import {importWorkbook,workbook} from './xlsx.mjs';
import {beijingFields,dashboard,exportData,localTime,pageRows,statistics,volunteers} from './reports.mjs';

const mime={html:'text/html; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',jpg:'image/jpeg',png:'image/png'};
const assetRoot=new URL('./public/',import.meta.url);
const assets=new Map();
for(const file of ['index.html','app.mjs','regions.mjs','style.css','emblem.jpg','wordmark.png']) {
  const path=new URL(file,assetRoot);
  if(!existsSync(path)) continue;
  const ext=file.split('.').at(-1), body=readFileSync(path);
  const compress=['css','mjs'].includes(ext);
  const brotli=compress?brotliCompressSync(body,{params:{[constants.BROTLI_PARAM_QUALITY]:4}}):null;
  const gzip=compress?gzipSync(body):null;
  const hash=createHash('sha256').update(body).digest('hex');
  assets.set('/'+file,{body,brotli,gzip,mime:mime[ext],etag:'W/"'+hash+'"',version:hash.slice(0,16)});
}
const versioned=path=>path+'?v='+assets.get(path).version;
const html=assets.get('/index.html')?.body.toString('utf8')
  .replace('href="/style.css"','href="'+versioned('/style.css')+'"')
  .replace('src="/app.mjs"','src="'+versioned('/app.mjs')+'"');
const projectRegions=versioned('/regions.mjs');
const json=(res,data,status=200)=>send(res,status,JSON.stringify(data),'application/json; charset=utf-8');
function send(res,status,body='',contentType='text/plain; charset=utf-8',headers={}) {
  res.writeHead(status,{'Content-Type':contentType,'Content-Length':Buffer.byteLength(body),...headers});
  res.end(body);
}
function sendAsset(req,res,file,version) {
  const cache=version===file.version?'public, max-age=31536000, immutable':'public, no-cache';
  const headers={'Cache-Control':cache,ETag:file.etag};
  if(file.brotli) headers.Vary='Accept-Encoding';
  if(req.headers['if-none-match']?.split(',').some(tag=>tag.trim()===file.etag||tag.trim()==='*')) {
    res.writeHead(304,headers);
    return res.end();
  }
  const accepted=new Set((req.headers['accept-encoding']||'').split(',').flatMap(value=>{
    const [name,...params]=value.trim().split(';');
    return params.some(param=>/^\s*q\s*=\s*0(?:\.0+)?\s*$/i.test(param))?[]:[name.trim().toLowerCase()];
  }));
  const encoding=file.brotli&&accepted.has('br')?'br':file.gzip&&accepted.has('gzip')?'gzip':'';
  const data=encoding==='br'?file.brotli:encoding==='gzip'?file.gzip:file.body;
  if(encoding) headers['Content-Encoding']=encoding;
  return send(res,200,req.method==='HEAD'?'':data,file.mime,{'Content-Length':data.length,...headers});
}
const download=(res,file)=>send(res,200,file.data,file.mime,{'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name)});
function baseHeaders(res,secure) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'");
  if(secure) res.setHeader('Strict-Transport-Security','max-age=31536000');
}
async function body(req,limit=512000) {
  requireThat(Number(req.headers['content-length']||0)<=limit,'请求文件超过大小限制',413);
  const chunks=[];
  let length=0;
  for await(const chunk of req) {
    length+=chunk.length;
    if(length>limit) throw new Problem(413,'请求文件超过大小限制');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJson(req,limit) {
  requireThat(/^application\/json(?:;|$)/i.test(req.headers['content-type']||''),'请求须使用 JSON',415);
  try {
    const data=JSON.parse((await body(req,limit)).toString('utf8'));
    requireThat(data&&typeof data==='object'&&!Array.isArray(data),'请求须为 JSON 对象');
    return data;
  } catch(error) {
    if(error.status) throw error;
    throw new Problem(400,'请求格式有误');
  }
}
function sameOrigin(req,configured) {
  if(req.headers['sec-fetch-site']==='cross-site') return false;
  const origin=req.headers.origin;
  if(!origin) return true;
  if(configured) return origin===configured;
  try {return new URL(origin).host===req.headers.host;} catch {return false;}
}
function csrfOK(session,header) {
  if(typeof header!=='string'||header.length!==session.csrf.length) return false;
  const a=Buffer.from(header),b=Buffer.from(session.csrf);
  return a.length===b.length&&timingSafeEqual(a,b);
}
const credentials = user => ({id:user.id,username:user.username,display_name:user.display_name,department_id:user.department_id,
  department:user.department,admin:user.department_id===ADMIN,must_change:!!user.must_change,csrf:user.csrf});
const cookie=(value,age,secure)=>'vol_session='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');
function session(db,req) {
  const token=(req.headers.cookie||'').match(/(?:^|;\s*)vol_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!token) return;
  return db.prepare('SELECT u.id,u.username,u.display_name,u.department_id,u.must_change,d.name AS department,s.hash,s.csrf FROM sessions s JOIN users u ON u.id=s.user_id JOIN departments d ON d.id=u.department_id WHERE s.hash=? AND s.expires>? AND u.active=1')
    .get(tokenHash(token),Date.now());
}
async function authenticate(db,res,input,secure) {
  const username=clean(input.username).slice(0,80);
  const user=db.prepare('SELECT u.*,d.name AS department FROM users u JOIN departments d ON u.department_id=d.id WHERE u.username=?').get(username);
  const pass=await checkLoginPassword(input.password,user?.password_hash);
  requireThat(pass&&user?.active,'账号或密码错误，或账号已停用',401);
  const token=randomBytes(32).toString('hex'), csrf=randomBytes(24).toString('hex'), age=settings(db).sessionHours*3600;
  transaction(db,()=>{
    const current=db.prepare('SELECT 1 FROM users WHERE id=? AND username=? AND password_hash=? AND active=1').get(user.id,user.username,user.password_hash);
    requireThat(current,'账号状态已更新，请重新登录',401);
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(tokenHash(token),user.id,csrf,Date.now()+age*1000);
    audit(db,user,'登录','account',user.id);
  });
  res.setHeader('Set-Cookie',cookie(token,age,secure));
  return credentials({...user,csrf});
}
function buildLimiter() {
  const map=new Map(), period=15*60*1000;
  return (key,maximum)=>{
    const now=Date.now();
    if(map.size>4000) {
      for(const [item,value] of map) if(value.until<now) map.delete(item);
      if(map.size>5000&&!map.has(key)) throw new Problem(429,'登录请求过于频繁，请稍后重试');
    }
    const value=map.get(key);
    const entry=value&&value.until>now?value:{count:0,until:now+period};
    requireThat(entry.count<maximum,'尝试次数过多，请在 15 分钟后重试',429);
    entry.count++;map.set(key,entry);
    return ()=>{entry.count=Math.max(0,entry.count-1);};
  };
}
function media(db,user,scope,id) {
  const item=db.prepare('SELECT * FROM media WHERE id=?').get(id);
  const linked=db.prepare('SELECT 1 FROM project_media m JOIN projects p ON p.id=m.project_id WHERE m.media_id=? AND p.deleted_at IS NULL AND (? IS NULL OR p.department_id=?)').get(id,scope,scope);
  const linkedAny=db.prepare('SELECT 1 FROM project_media WHERE media_id=?').get(id);
  requireThat(item&&(scope===null||linked||(item.owner===user.id&&!linkedAny)),'图片不存在或无权访问',404);
  return {mime:item.mime,data:Buffer.from(item.content)};
}
function auditRows(db,query) {
  const q=clean(query.q).toLowerCase();
  return db.prepare('SELECT id,actor_name,action,entity,entity_id,at FROM audit ORDER BY id DESC').all().filter(row=>
    (!query.entity||row.entity===query.entity)&&(!query.from||localTime(row.at).slice(0,10)>=query.from)&&
    (!query.to||localTime(row.at).slice(0,10)<=query.to)&&(!q||Object.values(row).some(v=>String(v).toLowerCase().includes(q))));
}
const notFound=()=>{throw new Problem(404,'页面或记录不存在');};
const numericId=value=>/^[1-9]\d{0,12}$/.test(value||'')?Number(value):null;
function pageContext(db,scope,full=true) {
  const departments=(scope===null?db.prepare('SELECT * FROM departments ORDER BY id').all():
    db.prepare('SELECT * FROM departments WHERE id=?').all(scope));
  if(!full) return {departments};
  const cfg=settings(db);
  return {departments,options:cfg.options,projectDefaults,addresses:cfg.addresses,announcement:cfg.announcement};
}
function appPage(db,path,user) {
  const location=path.replace(/\/$/,'');
  const projectForm=/^\/(admin|business)\/projects\/(new|\d+\/edit)$/.test(location);
  const departmentFilters=/^\/admin\/(projects|hours|review-projects|review-hours|beijing|stats|volunteers)$/.test(location);
  const context=user&&(projectForm||departmentFilters)?
    pageContext(db,location.startsWith('/admin/')?null:user.department_id,projectForm):null;
  const bootstrap=JSON.stringify({user:user?credentials(user):null,context}).replaceAll('&','&amp;').replaceAll('<','&lt;');
  return html.replace('<!--PROJECT_REGIONS-->',projectForm?'<link rel="modulepreload" href="'+projectRegions+'" id="project-regions">':'')
    .replace('<!--PLATFORM_BOOT-->',()=>'<template id="platform-boot">'+bootstrap+'</template>');
}

export function makeServer({db=openDatabase(),secure=process.env.VOL_HTTPS==='1',origin=process.env.VOL_ORIGIN||'',trustProxy=process.env.VOL_TRUST_PROXY==='1',server=createServer()}={}) {
  const rate=buildLimiter();
  server.on('request',async(req,res)=>{
    baseHeaders(res,secure);
    try {
      const url=new URL(req.url,'http://local.invalid'), path=url.pathname, q=Object.fromEntries(url.searchParams);
      const method=req.method;
      const changing=!['GET','HEAD'].includes(method);
      if(changing) requireThat(sameOrigin(req,origin),'请求来源不受信任',403);
      if(path==='/api/health'&&method==='GET') return json(res,{ok:true});
      if(path==='/api/login'&&method==='POST') {
        const ip=String(trustProxy?req.headers['x-real-ip']||req.socket.remoteAddress:req.socket.remoteAddress).slice(0,80);
        const undoIp=rate('ip:'+ip,45), input=await readJson(req,4096);
        const undoUser=rate('user:'+ip+':'+clean(input.username).toLowerCase().slice(0,80),10);
        const user=await authenticate(db,res,input,secure);
        undoIp();undoUser();
        return json(res,user);
      }
      if(['GET','HEAD'].includes(method)&&assets.has(path)&&path!=='/index.html') {
        return sendAsset(req,res,assets.get(path),q.v);
      }
      const user=session(db,req);
      const admin=user?.department_id===ADMIN;
      const isApi=path.startsWith('/api/');
      if(!isApi) {
        const adminPage=path==='/admin'||path.startsWith('/admin/');
        const businessPage=path==='/business'||path.startsWith('/business/');
        if(method!=='GET'||!['/','/login','/index.html','/choose','/account'].includes(path)&&!adminPage&&!businessPage) return notFound();
        if((adminPage||businessPage||path==='/choose'||path==='/account')&&!user) {
          res.writeHead(302,{Location:'/login'});return res.end();
        }
        if(user?.must_change&&path!=='/account') {
          res.writeHead(302,{Location:'/account'});return res.end();
        }
        if((adminPage||path==='/choose')&&!admin) throw new Problem(403,'此账号没有管理后台权限');
        return html?send(res,200,appPage(db,path,user),mime.html):notFound();
      }
      requireThat(user,'请先登录',401);
      if(changing) requireThat(csrfOK(user,req.headers['x-csrf-token']),'会话校验失败，请刷新后重试',403);
      if(path==='/api/me'&&method==='GET') return json(res,credentials(user));
      if(path==='/api/logout'&&method==='POST') {
        db.prepare('DELETE FROM sessions WHERE hash=?').run(user.hash);
        res.setHeader('Set-Cookie',cookie('',0,secure));
        return json(res,{ok:true});
      }
      if(path==='/api/password'&&method==='POST') {
        const ok=rate('password:'+user.id,10);
        const input=await readJson(req,4096);
        changePassword(db,user,input.oldPassword,input.password);
        ok();res.setHeader('Set-Cookie',cookie('',0,secure));
        return json(res,{ok:true});
      }
      requireThat(!user.must_change,'请修改初始密码并重新登录后再继续',403);
      const [,api,mode,resource,part,extra]=path.split('/');
      if(api!=='api'||!['admin','business'].includes(mode)) return notFound();
      if(mode==='admin') requireThat(admin,'此账号没有管理后台权限',403);
      const scope=mode==='admin'?null:user.department_id, id=numericId(part);
      if(resource==='context'&&method==='GET'&&!part) {
        return json(res,pageContext(db,scope));
      }
      if(resource==='dashboard'&&method==='GET'&&!part) return json(res,{...dashboard(db,scope),announcement:settings(db).announcement});
      if(resource==='stats'&&method==='GET'&&!part) return json(res,statistics(db,scope,q,q.paged==='1'));
      if(resource==='export'&&method==='GET'&&part&&!extra) return download(res,exportData(db,user,scope,part,q));
      if(resource==='media') {
        if(method==='GET'&&/^[a-f0-9-]{36}$/.test(part||'')&&!extra) {
          const file=media(db,user,scope,part);
          return send(res,200,file.data,file.mime);
        }
        if(method==='POST'&&!part) {
          let name;
          try {name=decodeURIComponent(req.headers['x-filename']||'未命名图片');} catch {throw new Problem(400,'图片名称无效');}
          const data=await body(req,3*1024*1024);
          return json(res,uploadImage(db,user,name,data,q.kind),201);
        }
      }
      if(resource==='projects') {
        if(scope!==null&&id&&extra==='prefill') {
          if(method==='GET') return json(res,getProjectPrefill(db,scope,id));
          if(method==='PUT') return json(res,saveProjectPrefill(db,user,scope,id,await readJson(req,1500000)));
        }
        if(method==='GET'&&!part) {
          const paged=!q.sort&&!dateOK(q.from)&&!dateOK(q.to);
          return json(res,paged?listProjects(db,scope,q,null,true):pageRows(listProjects(db,scope,q),q));
        }
        if(method==='GET'&&part==='choices'&&!extra) return json(res,q.search==='1'?
          searchProjects(db,scope,q):projectOptions(db,scope,q.archived==='1'));
        if(method==='GET'&&id&&!extra) {
          const p=getProject(db,id,scope);
          const linkedHours=db.prepare('SELECT count(*) AS n FROM hours WHERE project_id=?').get(id).n;
          const summary=scope===null&&q.hours==='1'?projectHourSummary(db,id,q):null;
          return json(res,{...p,linkedHours,prefillCount:prefillCount(db,id),...(summary?{hourSummary:summary}:{})});
        }
        if(method==='POST'&&!part) return json(res,writeProject(db,user,scope,null,await readJson(req)),201);
        if(method==='POST'&&part==='batch'&&!extra) return json(res,batch(db,user,scope,'project',await readJson(req)));
        if(method==='PUT'&&id&&!extra) return json(res,writeProject(db,user,scope,id,await readJson(req)));
        if(method==='DELETE'&&id&&!extra&&scope===null) return json(res,archiveOrDeleteProject(db,user,id,(await readJson(req)).version));
      }
      if(resource==='hours') {
        if(method==='GET'&&!part) return json(res,q.sort?pageRows(listHours(db,scope,q),q):listHours(db,scope,q,null,true));
        if(method==='GET'&&id&&!extra) return json(res,getHour(db,id,scope));
        if(method==='PUT'&&id&&!extra) return json(res,editHour(db,user,scope,id,await readJson(req)));
        if(method==='DELETE'&&id&&!extra&&scope===null) return json(res,deleteHour(db,user,id,(await readJson(req)).version));
        if(method==='POST'&&!extra) {
          if(part==='preview') return json(res,previewHours(db,scope,(await readJson(req,1500000)).rows));
          if(part==='import') return json(res,previewHours(db,scope,importWorkbook(await body(req,5*1024*1024))));
          if(part==='batch') return json(res,batch(db,user,scope,'hour',await readJson(req)));
          if(!part) {
            const input=await readJson(req,1500000);
            return json(res,addHours(db,user,scope,input.rows,input.status),201);
          }
        }
      }
      if(scope!==null) return notFound();
      if(resource==='beijing'&&id&&method==='GET'&&!extra) {
        const project=getProject(db,id);
        const volunteerRecords=q.volunteers==='0'?null:projectVolunteerRecords(db,id,{page:q.hourPage});
        return json(res,{project,fields:beijingFields(project),volunteerRecords});
      }
      if(resource==='accounts'&&!extra) {
        if(method==='GET'&&!part) return json(res,pageRows(accounts(db).filter(d=>!q.q||[d.name,d.username,d.display_name].some(x=>String(x||'').includes(q.q))),q));
        if(method==='PUT'&&id) {
          const input=await readJson(req);
          delete input.initialPassword;
          return json(res,writeAccount(db,user,id,input));
        }
      }
      if(resource==='settings'&&!part) {
        if(method==='GET') return json(res,settings(db));
        if(method==='PUT') return json(res,editSettings(db,user,await readJson(req)));
      }
      if(resource==='volunteers'&&!extra) {
        if(method==='GET'&&!part) return json(res,pageRows(volunteers(db,q),q));
        if(!part) return notFound();
        if(method==='GET') {
          let number;
          try {number=decodeURIComponent(part);} catch {return notFound();}
          const person=volunteers(db,{},number)[0];
          requireThat(person,'志愿者不存在',404);
          const criteria={...q,number};
          return json(res,{person,records:q.sort?pageRows(listHours(db,null,criteria),q):listHours(db,null,criteria,null,true)});
        }
        if(method==='PUT') {
          let number;
          try {number=decodeURIComponent(part);} catch {return notFound();}
          const name=clean((await readJson(req)).name);
          requireThat(name&&name.length<=100&&!/[\u0000-\u001f]/.test(name),'请输入正确的志愿者姓名');
          return json(res,transaction(db,()=>{
            const before=db.prepare('SELECT * FROM volunteers WHERE number=?').get(number);
            requireThat(before,'志愿者不存在',404);
            db.prepare('UPDATE volunteers SET name=? WHERE number=?').run(name,number);
            audit(db,user,'核对档案姓名','volunteer',number,before,{...before,name});
            return {ok:true};
          }));
        }
      }
      if(resource==='logs'&&method==='GET'&&!extra) {
        if(!part) return json(res,pageRows(auditRows(db,q),q));
        if(part==='export') {
          const rows=auditRows(db,q);
          const data=workbook([{name:'操作日志',rows:[['编号','操作时间（北京时间）','操作人','行为','对象类型','对象编号'],...rows.map(x=>[
            x.id,localTime(x.at),x.actor_name,x.action,x.entity,x.entity_id])]}]);
          audit(db,user,'导出','audit','list',null,{query:q,count:rows.length});
          return download(res,{name:'系统操作日志.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',data});
        }
        if(id) {
          const log=db.prepare('SELECT * FROM audit WHERE id=?').get(id);
          requireThat(log,'日志不存在',404);
          return json(res,log);
        }
      }
      return notFound();
    } catch(error) {
      const status=error.status||500;
      if(status===500) console.error(error);
      const message=status===500?'系统暂时无法处理请求':error.message;
      if(res.headersSent||res.destroyed) return res.end();
      if(req.url?.startsWith('/api/')) return json(res,{error:message},status);
      return send(res,status,message);
    }
  });
  server.requestTimeout=30000;
  server.headersTimeout=12000;
  server.maxRequestsPerSocket=200;
  return server;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]) {
  const host=process.env.VOL_HOST||'127.0.0.1', port=Number(process.env.VOL_PORT||3000);
  makeServer().listen(port,host,()=>console.log('志愿服务管理平台 http://'+host+':'+port));
}
