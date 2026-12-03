import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {randomBytes,scrypt,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';

export const dbPath = () => resolve(process.env.VOL_DB || 'data/platform.sqlite');
export const departments = [
  ['历史学系团委组织部','组织部','团委'],
  ['历史学系团委宣传部','宣传部','团委'],
  ['历史学系团委学术学业发展部','学术学业发展部','团委'],
  ['历史学系团委社会调研部','社会调研部','团委'],
  ['历史学系团委权益与体育部','权益与体育部','团委'],
  ['历史学系学生会生活联络中心','生活联络中心','学生会'],
  ['历史学系学生会文体中心','文体中心','学生会'],
  ['历史学系学生会新媒体中心','新媒体中心','学生会'],
  ['历史学系青年志愿者协会','青年志愿者协会','青年志愿者协会'],
  ['历史学系研会综合部','研会综合部','研究生会'],
  ['历史学系研会就业部','研会就业部','研究生会'],
  ['历史学系研会学术部','研会学术部','研究生会'],
  ['其它','其它','其它组织']
];
export const ADMIN = 9;
const departmentInitials=[
  'lsxxtwzzb','lsxxtwxcb','lsxxtwxsxyfzb','lsxxtwshdyb','lsxxtwqyytyb',
  'lsxxxshshllzx','lsxxxshwtzx','lsxxxshxmtzx','lsxxqnzyzxh',
  'lsxxyhzhb','lsxxyhjyb','lsxxyhxsb','qt'
];
export function initialUsername(departmentId) {
  return departmentInitials[departmentId-1]??null;
}
export const optionKeys = {
  audience:'服务对象',category:'服务类别',checkRule:'打卡规则',recruitment:'志愿者招募范围',support:'志愿者保障'
};
const builtInOptions = {
  audience:['儿童','青少年','孤寡老人','残障人士','优抚对象','特困群体','其它'],
  category:['其它类别'],
  checkRule:['默认打卡规则'],
  recruitment:['历史学系青年志愿者协会','其它途径'],
  support:['志愿者保险','集中乘车','交通补贴','餐饮或食物','提供饮水','提供住宿','志愿者服装','志愿服务工具',
    '免费体检','专项培训','志愿服务证书','其它','其它-志愿时长']
};
export const fixedOptionKeys=['category','checkRule'];
export const projectDefaults = {
  audience:['其它'],category:builtInOptions.category,checkRule:builtInOptions.checkRule,
  recruitment:['历史学系青年志愿者协会'],support:['其它-志愿时长'],
  region:'北京-北京',location:'北京市海淀区颐和园路5号北京大学',training:false
};
const initial = {options:Object.fromEntries(Object.keys(optionKeys).map(k=>[k,[]])),
  addresses:[], volunteerPattern:'', announcement:'', sessionHours:10};
export const databaseVersion=3;
export function openDatabase(path = dbPath()) {
  if (path !== ':memory:') mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL');
  const version=()=>db.prepare('PRAGMA user_version').get().user_version;
  try {
    if(version()===0) transaction(db,()=>{
      if(version()===0) db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'));
    });
    for(const previousVersion of [1,2]) {
      if(version()!==previousVersion) continue;
      db.exec('PRAGMA foreign_keys=OFF');
      try {
        transaction(db,()=>{
          if(version()!==previousVersion) return;
          db.exec(readFileSync(new URL(`schema-v${previousVersion+1}.sql`,import.meta.url),'utf8'));
          if(db.prepare('PRAGMA foreign_key_check').get()) throw new Error('数据库升级后外键校验失败');
        });
      } finally { db.exec('PRAGMA foreign_keys=ON'); }
    }
    if(version()!==databaseVersion) throw new Error('不支持的数据库版本');
    transaction(db,()=>{
      db.exec(`CREATE TABLE IF NOT EXISTS project_hour_prefills (
        project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
        rows_json TEXT NOT NULL,
        saved_by INTEGER NOT NULL REFERENCES users(id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS hours_live_project ON hours(project_id,id DESC) WHERE deleted_at IS NULL;`);
      const insert=db.prepare('INSERT OR IGNORE INTO departments VALUES(?,?,?,?)');
      const updateGroup=db.prepare('UPDATE departments SET group_name=? WHERE id=? AND group_name<>?');
      departments.forEach((entry,index)=>{
        insert.run(index+1,...entry);
        const group=entry[2];
        updateGroup.run(group,index+1,group);
      });
      const seed=db.prepare('INSERT OR IGNORE INTO config VALUES(?,?)');
      for(const [key,value] of Object.entries(initial)) seed.run(key,JSON.stringify(value));
    });
    return db;
  } catch(error) {
    db.close();
    throw error;
  }
}
export function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
export function settings(db) {
  const config=Object.fromEntries(db.prepare('SELECT * FROM config').all().map(row=>[row.key,JSON.parse(row.value)]));
  config.options=Object.fromEntries(Object.entries(builtInOptions).map(([key,values])=>[
    key,[...new Set([...values,...(fixedOptionKeys.includes(key)?[]:config.options[key]||[])])]
  ]));
  return config;
}
export const tokenHash = value => createHash('sha256').update(value).digest('hex');
export function validPassword(value) {
  return typeof value === 'string' && [...value].length >= 8 && Buffer.byteLength(value) <= 256;
}
const scryptOptions={N:32768,r:8,p:1,maxmem:64*1024*1024};
const scryptAsync=promisify(scrypt);
export function passwordHash(value) {
  const salt = randomBytes(24).toString('hex');
  return salt+':'+scryptSync(value,salt,64,scryptOptions).toString('hex');
}
const dummyHash = passwordHash('dummy-password-for-pattern');
export function checkPassword(value,hash=dummyHash) {
  if (typeof value !== 'string' || Buffer.byteLength(value)>256) return false;
  const [salt,key] = hash.split(':');
  const digest = scryptSync(value,salt,64,scryptOptions);
  return timingSafeEqual(digest,Buffer.from(key,'hex'));
}
export async function checkLoginPassword(value,hash=dummyHash) {
  if (typeof value !== 'string' || Buffer.byteLength(value)>256) return false;
  const [salt,key]=hash.split(':');
  const digest=await scryptAsync(value,salt,64,scryptOptions);
  return timingSafeEqual(digest,Buffer.from(key,'hex'));
}
export function audit(db,user,action,entity,id,before=null,after=null) {
  db.prepare('INSERT INTO audit(actor,actor_name,action,entity,entity_id,before_json,after_json) VALUES(?,?,?,?,?,?,?)')
    .run(user?.id??null,user?.display_name??'系统维护',action,entity,String(id),
      before===null?null:JSON.stringify(before),after===null?null:JSON.stringify(after));
}
