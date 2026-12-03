import {existsSync,statSync,mkdirSync,openSync,readFileSync,writeFileSync,fsyncSync,closeSync,unlinkSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {backup,DatabaseSync} from 'node:sqlite';
import {ADMIN,audit,databaseVersion,dbPath,departments,initialUsername,openDatabase,passwordHash,transaction,validPassword} from './db.mjs';
import {addAdministrator,initializeLocalAccounts,writeAccount} from './accounts.mjs';

const [command,...args]=process.argv.slice(2);
const fromStdin=args.includes('--password-stdin');
const positional=args.filter(arg=>arg!=='--password-stdin');
const [filename]=positional;
async function adminPassword() {
  let value;
  if(fromStdin) {
    if(process.stdin.isTTY) throw new Error('请直接运行命令以使用隐藏输入，或通过标准输入传入密码');
    const chunks=[];
    let bytes=0;
    for await(const chunk of process.stdin) {
      bytes+=chunk.length;
      if(bytes>258) throw new Error('密码最多 256 字节');
      chunks.push(chunk);
    }
    value=Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/,'');
  } else {
    if(!process.stdin.isTTY) throw new Error('请在 SSH 或服务器终端设置密码，自动部署可使用 --password-stdin');
    const hiddenOutput=new Writable({write(_chunk,_encoding,done){done();}});
    const prompt=createInterface({input:process.stdin,output:hiddenOutput,terminal:true,historySize:0});
    const cancel=new AbortController();
    prompt.on('SIGINT',()=>cancel.abort());
    prompt.once('close',()=>cancel.abort());
    const ask=async text=>{
      process.stderr.write(text);
      try {return await prompt.question('',{signal:cancel.signal});}
      finally {process.stderr.write('\n');}
    };
    try {
      value=await ask('设置青协管理员密码（输入时不显示）：');
      if(value!==await ask('再次输入密码：')) throw new Error('两次输入的密码不一致');
    } catch(error) {
      if(cancel.signal.aborted) throw new Error('已取消密码设置');
      throw error;
    } finally {prompt.close();}
  }
  if(!validPassword(value)||/[\r\n\0]/.test(value)) throw new Error('密码至少 8 个字符，最多 256 字节，不含换行符');
  return value;
}
async function snapshot(db,destination) {
  if(existsSync(destination)) throw new Error('目标文件已存在，请使用新的文件名');
  mkdirSync(dirname(destination),{recursive:true,mode:0o700});
  await backup(db,destination);
  const check=new DatabaseSync(destination,{readOnly:true});
  try {
    if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') throw new Error('备份完整性检查失败');
  } finally {check.close();}
}
function readPresetPasswords(path) {
  const file=statSync(path);
  if(!file.isFile()||file.size>16384) throw new Error('请提供不超过 16 KB 的私有 JSON 清单');
  let entries;
  try {entries=JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));}
  catch {throw new Error('无法读取私有 JSON 清单');}
  const expected=new Set(departments.map((_,index)=>initialUsername(index+1)));
  if(!Array.isArray(entries)||entries.length!==expected.size) throw new Error('私有清单须包含全部部门账号，每个账号只出现一次');
  const passwords=new Map();
  for(const entry of entries) {
    if(!expected.delete(entry?.username)) throw new Error('私有清单含未知或重复的部门账号');
    const value=entry.password;
    if(typeof value!=='string'||[...value].length<6||Buffer.byteLength(value)>256||/[\u0000-\u001f\u007f]/.test(value))
      throw new Error('预设临时密码须为至少 6 个字符，最多 256 字节，且不含控制字符');
    passwords.set(entry.username,value);
  }
  return passwords;
}
try {
  if(command==='init') {
    if(positional.length>1||filename?.startsWith('--')) throw new Error('用法：node manage.mjs init [账号] [--password-stdin]');
    const password=await adminPassword();
    const db=openDatabase();
    try {
      const {account}=writeAccount(db,null,ADMIN,{username:filename||'qingxie',display_name:'历史学系青年志愿者协会',initialPassword:password},true);
      console.log('已创建青协管理员账号 '+account.username+'。请用刚设置的密码登录服务器网页。');
    } finally {db.close();}
  } else if(command==='add-admin') {
    if(positional.length!==1||filename.startsWith('--'))
      throw new Error('用法：node manage.mjs add-admin 账号 [--password-stdin]');
    const password=await adminPassword();
    const db=openDatabase();
    try {
      const account=addAdministrator(db,filename,password);
      console.log('已创建青协管理员账号 '+account.username+'。首次登录须修改密码。');
    } finally {db.close();}
  } else if(command==='import-initial-accounts') {
    if(fromStdin||positional.length!==1||filename.startsWith('--'))
      throw new Error('用法：node manage.mjs import-initial-accounts <私有 JSON 清单路径>');
    const passwords=readPresetPasswords(filename);
    const db=openDatabase();
    try {
      const {created,conflicts}=initializeLocalAccounts(db,{passwords});
      console.log('已导入 '+created.length+' 个新账号。使用预设密码登录后须立即改密。');
      if(conflicts.length) console.warn('这些部门的预定账号名已被占用：'+conflicts.join('、'));
    } finally {db.close();}
  } else if(command==='init-departments') {
    if(fromStdin||positional.length>1||filename?.startsWith('--'))
      throw new Error('用法：node manage.mjs init-departments [私有清单路径]');
    const db=openDatabase(), destination=filename&&resolve(filename);
    let opened=false, terminalList='';
    try {
      if(!db.prepare('SELECT 1 FROM users WHERE department_id=?').get(ADMIN)) throw new Error('请先运行 node manage.mjs init 设置管理员账号');
      const {created,conflicts}=initializeLocalAccounts(db,{includeAdmin:false,deliver(accounts){
        const contents=['部门\t账号\t临时密码',...accounts.map(({account,temporary})=>
          [account.display_name,account.username,temporary].join('\t'))].join('\n')+'\n';
        if(!destination) {terminalList=contents;return;}
        const fd=openSync(destination,'wx',0o600);
        opened=true;
        try {writeFileSync(fd,contents,'utf8');fsyncSync(fd);}
        finally {closeSync(fd);}
      }});
      if(terminalList) process.stdout.write(terminalList);
      if(created.length) console.log('已创建 '+created.length+' 个部门账号，首次登录须更改密码。'+(destination?'私有清单 '+destination:''));
      else console.log('没有需要新建的部门账号。');
      if(conflicts.length) console.warn('这些部门的预定账号名已被占用：'+conflicts.join('、'));
    } catch(error) {
      if(opened) unlinkSync(destination);
      throw error;
    } finally {db.close();}
  } else if(command==='reset-admin') {
    if(positional.length>1||filename?.startsWith('--')) throw new Error('用法：node manage.mjs reset-admin [账号] [--password-stdin]');
    if(!existsSync(dbPath())) throw new Error('数据库不存在，请先初始化');
    const password=await adminPassword();
    const db=openDatabase();
    try {
      const admin=transaction(db,()=>{
        const user=filename
          ? db.prepare('SELECT id,username FROM users WHERE department_id=? AND username=?').get(ADMIN,filename)
          : db.prepare('SELECT id,username FROM users WHERE department_id=? ORDER BY id LIMIT 1').get(ADMIN);
        if(!user) throw new Error('找不到指定的青协管理员账号');
        db.prepare('UPDATE users SET password_hash=?,must_change=0 WHERE id=?').run(passwordHash(password),user.id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
        audit(db,null,'本机恢复管理员密码','account',user.id);
        return user;
      });
      console.log('已更新青协管理员账号 '+admin.username+' 的密码，并结束已有会话。');
    } finally {db.close();}
  } else if(command==='backup'&&filename) {
    if(!existsSync(dbPath())) throw new Error('运行数据库不存在');
    const db=openDatabase(), target=resolve(filename);
    try {await snapshot(db,target);console.log('备份校验通过 '+target);} finally {db.close();}
  } else if(command==='restore'&&filename) {
    const source=resolve(filename), target=dbPath();
    if(!existsSync(source)||!statSync(source).isFile()) throw new Error('备份文件不存在');
    const db=new DatabaseSync(source,{readOnly:true});
    try {
      const version=db.prepare('PRAGMA user_version').get().user_version;
      if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||version<1||version>databaseVersion) {
        throw new Error('备份损坏或版本不符');
      }
      await snapshot(db,target);
    } finally {db.close();}
    const restored=openDatabase();
    try {
      transaction(restored,()=>{
        restored.exec('DELETE FROM sessions');
        audit(restored,null,'从备份恢复','database','restore');
      });
    } finally {restored.close();}
    console.log('数据库已恢复至新路径 '+target);
  } else {
    throw new Error('用法：npm run manage -- init [账号] [--password-stdin] | add-admin 账号 [--password-stdin] | import-initial-accounts <私有 JSON 清单路径> | init-departments [私有清单路径] | reset-admin [账号] [--password-stdin] | backup <备份路径> | restore <备份路径>');
  }
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}
