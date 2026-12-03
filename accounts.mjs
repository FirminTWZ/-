import {randomBytes} from 'node:crypto';
import {ADMIN,audit,checkPassword,fixedOptionKeys,initialUsername,optionKeys,passwordHash,settings,transaction,validPassword} from './db.mjs';
import {clean,requireThat} from './business.mjs';

export const randomPassword=()=>randomBytes(20).toString('base64url');
const accountFields='id,department_id,username,display_name,active,must_change,created_at';
const userByDepartment=(db,id)=>db.prepare('SELECT '+accountFields+' FROM users WHERE department_id=? ORDER BY id LIMIT 1').get(id);
function accountUsername(value) {
  const username=clean(value);
  requireThat(/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,39}$/.test(username),'账号须为 2 至 40 位字母、数字、点、连字符或下划线，以字母或数字开头');
  return username;
}

export function addAdministrator(db,name,password) {
  const username=accountUsername(name);
  requireThat(validPassword(password),'密码至少 8 个字符，且最多 256 字节');
  return transaction(db,()=>{
    requireThat(userByDepartment(db,ADMIN),'请先初始化青协管理员');
    requireThat(!db.prepare('SELECT 1 FROM users WHERE username=?').get(username),'账号名称已被使用',409);
    const {lastInsertRowid}=db.prepare('INSERT INTO users(department_id,username,display_name,password_hash,must_change) VALUES(?,?,?,?,1)')
      .run(ADMIN,username,username,passwordHash(password));
    const account=db.prepare('SELECT '+accountFields+' FROM users WHERE id=?').get(lastInsertRowid);
    audit(db,null,'创建管理员账号','account',account.id,null,account);
    return account;
  });
}
export function initializeLocalAccounts(db,{includeAdmin=true,deliver,passwords}={}) {
  return transaction(db,()=>{
    const created=[], conflicts=[];
    const insert=db.prepare('INSERT INTO users(department_id,username,display_name,password_hash,must_change) VALUES(?,?,?,?,1)');
    const used=db.prepare('SELECT 1 FROM users WHERE username=?');
    for(const {id,name} of db.prepare('SELECT id,name FROM departments ORDER BY id').all()) {
      const username=initialUsername(id);
      if(!username||!includeAdmin&&id===ADMIN||userByDepartment(db,id)) continue;
      if(used.get(username)) {conflicts.push(name);continue;}
      const temporary=passwords?passwords.get(username):randomPassword();
      insert.run(id,username,name,passwordHash(temporary));
      const account=userByDepartment(db,id);
      audit(db,null,'创建账号','account',account.id,null,account);
      created.push({account,temporary});
    }
    if(created.length) deliver?.(created);
    return {created,conflicts};
  });
}
export function accounts(db) {
  return db.prepare("SELECT d.*,u.id AS user_id,u.username,u.display_name,u.active,u.created_at,(SELECT count(*) FROM projects p WHERE p.department_id=d.id AND p.deleted_at IS NULL) AS projects,(SELECT count(*) FROM hours h WHERE h.department_id=d.id AND h.deleted_at IS NULL) AS hours FROM departments d LEFT JOIN users u ON u.id=(SELECT id FROM users WHERE department_id=d.id ORDER BY id LIMIT 1) ORDER BY d.id").all();
}
export function writeAccount(db,actor,department,data,bootstrap=false) {
  return transaction(db,()=>{
    requireThat(db.prepare('SELECT 1 FROM departments WHERE id=?').get(department),'部门不存在',404);
    const before=userByDepartment(db,department);
    if(bootstrap) requireThat(department===ADMIN&&!before,'管理员已初始化');
    const username=accountUsername(data.username??before?.username),displayName=clean(data.display_name??before?.display_name);
    requireThat(displayName&&displayName.length<=80,'请输入不超过 80 字的账号显示名称');
    requireThat(!db.prepare('SELECT 1 FROM users WHERE username=? AND id<>?').get(username,before?.id??0),'账号名称已被使用',409);
    const active=typeof data.active==='boolean'?data.active:before?!!before.active:true;
    requireThat(department!==ADMIN||active,'超级管理员账号须保持启用');
    const reset=data.reset===true||!before;
    requireThat(!(reset&&department===ADMIN&&!bootstrap),'请在部门账号设置中修改青协账号密码，或在服务器上恢复');
    const temporary=reset?(data.initialPassword||randomPassword()):undefined;
    const mustChange=+(reset&&(!bootstrap||!data.initialPassword));
    if(reset) requireThat(validPassword(temporary),'密码至少 8 个字符，且最多 256 字节');
    if(before) {
      db.prepare('UPDATE users SET username=?,display_name=?,active=? WHERE id=?').run(username,displayName,+active,before.id);
      if(reset) db.prepare('UPDATE users SET password_hash=?,must_change=? WHERE id=?').run(passwordHash(temporary),mustChange,before.id);
      if(reset||!active||before.username!==username) db.prepare('DELETE FROM sessions WHERE user_id=?').run(before.id);
    } else {
      db.prepare('INSERT INTO users(department_id,username,display_name,password_hash,active,must_change) VALUES(?,?,?,?,?,?)')
        .run(department,username,displayName,passwordHash(temporary),+active,mustChange);
    }
    const account=userByDepartment(db,department);
    audit(db,actor,reset?(before?'重置密码':'创建账号'):'修改账号','account',account.id,before,account);
    return {account,temporary};
  });
}
export function changePassword(db,user,oldValue,newValue) {
  requireThat(validPassword(newValue),'新密码至少 8 个字符，且最多 256 字节');
  requireThat(oldValue!==newValue,'请使用与当前密码不同的新密码');
  return transaction(db,()=>{
    const row=db.prepare('SELECT password_hash FROM users WHERE id=? AND active=1').get(user.id);
    requireThat(row&&checkPassword(oldValue,row.password_hash),'当前密码错误');
    db.prepare('UPDATE users SET password_hash=?,must_change=0 WHERE id=?').run(passwordHash(newValue),user.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
    audit(db,user,'修改密码','account',user.id);
  });
}
export function editSettings(db,user,data) {
  return transaction(db,()=>{
    const before=settings(db), next={...before}, options=data.options;
    if(options!==undefined) {
      requireThat(options&&typeof options==='object'&&!Array.isArray(options),'选项设置格式错误');
      for(const key of Object.keys(optionKeys)) {
        const values=options[key];
        if(values===undefined||fixedOptionKeys.includes(key)) continue;
        requireThat(Array.isArray(values)&&values.length<=200&&values.every(v=>clean(v)&&clean(v).length<=120),optionKeys[key]+'须为不超过 200 条的选项');
        next.options[key]=[...new Set(values.map(clean))];
      }
    }
    if(data.addresses!==undefined) {
      requireThat(Array.isArray(data.addresses)&&data.addresses.length<=1000,'地址目录最多 1000 条');
      const addresses=data.addresses.map(a=>({region:clean(a?.region),location:clean(a?.location)}));
      requireThat(addresses.every(a=>a.region&&a.location&&a.region.length<=120&&a.location.length<=250),'每个地址须填写区域和地点');
      requireThat(new Set(addresses.map(a=>a.location)).size===addresses.length,'地址目录内地点须唯一');
      next.addresses=addresses;
    }
    if(data.volunteerPattern!==undefined) {
      const allowed=clean(data.volunteerPattern);
      requireThat(allowed.length<=150&&(!allowed||/^[\p{L}\p{N}_./-]+$/u.test(allowed)),'编号额外字符白名单无效');
      next.volunteerPattern=allowed;
    }
    if(data.announcement!==undefined) {
      next.announcement=clean(data.announcement);
      requireThat(next.announcement.length<=1000,'公告最多 1000 字');
    }
    if(data.sessionHours!==undefined) {
      const hours=Number(data.sessionHours);
      requireThat(Number.isInteger(hours)&&hours>=1&&hours<=24,'登录会话期限为 1 至 24 小时');
      next.sessionHours=hours;
    }
    const update=db.prepare('UPDATE config SET value=? WHERE key=?');
    for(const [key,value] of Object.entries(next)) update.run(JSON.stringify(value),key);
    audit(db,user,'修改','config','settings',before,next);
    return next;
  });
}
