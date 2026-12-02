import {existsSync,statSync,mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {backup,DatabaseSync} from 'node:sqlite';
import {ADMIN,audit,databaseVersion,dbPath,openDatabase,passwordHash,transaction} from './db.mjs';
import {randomPassword,writeAccount} from './accounts.mjs';

const [command,filename]=process.argv.slice(2);
async function snapshot(db,destination) {
  if(existsSync(destination)) throw new Error('目标文件已存在，请使用新的文件名');
  mkdirSync(dirname(destination),{recursive:true,mode:0o700});
  await backup(db,destination);
  const check=new DatabaseSync(destination,{readOnly:true});
  try {
    if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') throw new Error('备份完整性检查失败');
  } finally {check.close();}
}
try {
  if(command==='init') {
    const db=openDatabase();
    const result=writeAccount(db,null,ADMIN,{username:filename||'qingxie',display_name:'历史学系青年志愿者协会'},true);
    console.log('青协部门账号 '+result.account.username+'\n随机初始密码 '+result.temporary);
    db.close();
  } else if(command==='reset-admin') {
    if(!existsSync(dbPath())) throw new Error('数据库不存在，请先初始化');
    const db=openDatabase(), temporary=randomPassword();
    const admin=transaction(db,()=>{
      const user=db.prepare('SELECT id,username FROM users WHERE department_id=?').get(ADMIN);
      if(!user) throw new Error('管理员尚未初始化');
      db.prepare('UPDATE users SET password_hash=?,must_change=0 WHERE id=?').run(passwordHash(temporary),user.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
      audit(db,null,'本机恢复管理员密码','account',user.id);
      return user;
    });
    console.log('青协部门账号 '+admin.username+'\n重置后的密码 '+temporary);
    db.close();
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
      if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||![1,databaseVersion].includes(version)) {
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
    throw new Error('用法：npm run manage -- init [账号] | reset-admin | backup <备份路径> | restore <备份路径>');
  }
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}
