import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {checkPassword,departments,initialUsername,openDatabase} from '../db.mjs';
import {changePassword,writeAccount} from '../accounts.mjs';

async function launch(path) {
  const child=spawn(process.execPath,['launch-local.mjs','--no-browser'],{
    cwd:new URL('..',import.meta.url),env:{...process.env,VOL_DB:path,VOL_PORT:'0'},windowsHide:true
  });
  const ended=once(child,'close');
  let output='', errors='';
  child.stderr.setEncoding('utf8').on('data',chunk=>{errors+=chunk;});
  child.stdout.setEncoding('utf8');
  let timer;
  try {
    await Promise.race([
      new Promise(resolve=>{
        child.stdout.on('data',chunk=>{
          output+=chunk;
          if (/http:\/\/127\.0\.0\.1:\d+\/login/.test(output)) resolve();
        });
      }),
      ended.then(([code])=>{throw new Error('启动进程提前结束 '+code+' '+errors);}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('等待启动超时 '+errors)),12000);})
    ]);
    return output;
  } finally {
    clearTimeout(timer);
    child.kill();
    await ended;
  }
}

test('本机启动为新账号启用首次改密，并保留后续密码',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'pku-launch-test-'));
  const path=join(directory,'platform.sqlite');
  const credentials=()=>{
    const db=new DatabaseSync(path,{readOnly:true});
    try {return db.prepare('SELECT department_id,username,password_hash,must_change FROM users ORDER BY department_id').all();}
    finally {db.close();}
  };
  try {
    const first=await launch(path);
    assert.match(first,/已设置 13 个初始账号/);
    const passwords=new Map(Array.from(first.matchAll(/账号 ([a-z0-9]+)　随机初始密码 ([A-Za-z0-9_-]+)/g),
      ([,name,password])=>[name,password]));
    assert.equal(passwords.size,13);
    assert.equal(new Set(passwords.values()).size,13);
    const seeded=credentials();
    assert.equal(seeded.length,13);
    assert.equal(seeded[8].username,'lsxxqnzyzxh');
    assert.equal(seeded[12].username,'qt');
    for(const account of seeded) {
      assert.equal(account.username,initialUsername(account.department_id));
      assert.equal(account.must_change,1);
      assert.equal(checkPassword(passwords.get(account.username),account.password_hash),true);
    }
    const db=openDatabase(path);
    try {
      const other=db.prepare('SELECT id,department_id FROM users WHERE username=?').get('qt');
      assert.throws(()=>changePassword(db,other,passwords.get('qt'),'Seven77'),/至少 8/);
      changePassword(db,other,passwords.get('qt'),'Eight888');
    } finally {db.close();}
    const before=credentials();
    assert.equal(before[12].must_change,0);
    assert.equal(checkPassword('Eight888',before[12].password_hash),true);
    const second=await launch(path);
    assert.doesNotMatch(second,/个初始账号/);
    assert.deepEqual(credentials(),before);
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('本机启动只为缺少账号的部门建号',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'pku-launch-upgrade-'));
  const path=join(directory,'platform.sqlite');
  try {
    const db=openDatabase(path);
    writeAccount(db,null,9,{username:'existing-admin',display_name:'青协'},true);
    writeAccount(db,null,1,{username:'existing-dept',display_name:'组织部'});
    const before=db.prepare('SELECT * FROM users ORDER BY department_id').all();
    db.close();
    const output=await launch(path);
    assert.match(output,/已设置 11 个初始账号/);
    assert.doesNotMatch(output,/账号 existing-/);
    const updated=new DatabaseSync(path,{readOnly:true});
    try {
      assert.deepEqual(updated.prepare('SELECT * FROM users WHERE department_id IN (1,9) ORDER BY department_id').all(),before);
    } finally {updated.close();}
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('服务器初始化和恢复使用管理员提供的密码，并避免输出明文',()=>{
  const directory=mkdtempSync(join(tmpdir(),'pku-server-credentials-'));
  const path=join(directory,'platform.sqlite');
  const run=(args,input)=>spawnSync(process.execPath,['manage.mjs',...args],{
    cwd:new URL('..',import.meta.url),env:{...process.env,VOL_DB:path},input,encoding:'utf8',windowsHide:true
  });
  const read=()=>{
    const db=new DatabaseSync(path,{readOnly:true});
    try {return db.prepare('SELECT username,password_hash FROM users WHERE department_id=9').get();}
    finally {db.close();}
  };
  const setupPassword='synthetic-cli-test-initial-pass';
  const recoveredPassword='synthetic-cli-test-updated-pass';
  try {
    assert.notEqual(run(['init']).status,0);
    const setup=run(['init','--password-stdin'],setupPassword+'\r\n');
    assert.equal(setup.status,0,setup.stderr);
    assert.equal(setup.stdout.includes(setupPassword),false);
    assert.equal(read().username,'qingxie');
    assert.equal(checkPassword(setupPassword,read().password_hash),true);
    const privateList=join(directory,'departments.txt');
    const provision=run(['init-departments',privateList]);
    assert.equal(provision.status,0,provision.stderr);
    const manifest=readFileSync(privateList,'utf8');
    const labels=manifest.trim().split('\n').slice(1).map(row=>row.split('\t'));
    assert.equal(labels.length,12);
    assert.equal(new Set(labels.map(row=>row[2])).size,12);
    const db=new DatabaseSync(path,{readOnly:true});
    try {
      const saved=db.prepare('SELECT username,password_hash,must_change FROM users WHERE department_id<>9').all();
      assert.equal(saved.length,12);
      for(const account of saved) {
        assert.equal(account.must_change,1);
        const password=labels.find(row=>row[1]===account.username)[2];
        assert.equal(checkPassword(password,account.password_hash),true);
        assert.equal(provision.stdout.includes(password),false);
      }
    } finally {db.close();}
    const repeated=run(['init-departments',privateList]);
    assert.equal(repeated.status,0,repeated.stderr);
    assert.match(repeated.stdout,/没有需要新建/);
    assert.equal(readFileSync(privateList,'utf8'),manifest);
    assert.notEqual(run(['reset-admin','--password-stdin'],'bad\n').status,0);
    assert.equal(checkPassword(setupPassword,read().password_hash),true);
    const reset=run(['reset-admin','--password-stdin'],recoveredPassword+'\n');
    assert.equal(reset.status,0,reset.stderr);
    assert.equal(reset.stdout.includes(recoveredPassword),false);
    assert.equal(checkPassword(recoveredPassword,read().password_hash),true);
  } finally {rmSync(directory,{recursive:true,force:true});}
});

test('导入私有清单为各部门设置预定临时密码，并保留后来更改的密码',()=>{
  const directory=mkdtempSync(join(tmpdir(),'pku-preset-credentials-'));
  const dbPath=join(directory,'platform.sqlite');
  const manifest=join(directory,'departments.json');
  const entries=departments.map((_,index)=>({username:initialUsername(index+1),password:'test-'+String(index).padStart(2,'0')}));
  const run=()=>spawnSync(process.execPath,['manage.mjs','import-initial-accounts',manifest],{
    cwd:new URL('..',import.meta.url),env:{...process.env,VOL_DB:dbPath},encoding:'utf8',windowsHide:true
  });
  try {
    writeFileSync(manifest,JSON.stringify([...entries.slice(0,-1),entries[0]]));
    assert.notEqual(run().status,0);
    writeFileSync(manifest,JSON.stringify(entries));
    const result=run();
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/已导入 13 个新账号/);
    const db=openDatabase(dbPath);
    try {
      const users=db.prepare('SELECT id,department_id,username,password_hash,must_change FROM users ORDER BY department_id').all();
      assert.equal(users.length,entries.length);
      for(const [index,user] of users.entries()) {
        assert.equal(user.username,entries[index].username);
        assert.equal(user.must_change,1);
        assert.equal(checkPassword(entries[index].password,user.password_hash),true);
        assert.equal(result.stdout.includes(entries[index].password),false);
      }
      changePassword(db,users.at(-1),entries.at(-1).password,'updated-test-pass');
      const again=run();
      assert.equal(again.status,0,again.stderr);
      assert.match(again.stdout,/已导入 0 个新账号/);
      const saved=db.prepare('SELECT must_change,password_hash FROM users WHERE id=?').get(users.at(-1).id);
      assert.equal(saved.must_change,0);
      assert.equal(checkPassword('updated-test-pass',saved.password_hash),true);
    } finally {db.close();}
  } finally {rmSync(directory,{recursive:true,force:true});}
});
