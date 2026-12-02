import {execFile} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {dbPath,openDatabase} from './db.mjs';
import {initializeLocalAccounts} from './accounts.mjs';
import {makeServer} from './server.mjs';

const host = '127.0.0.1';
const port = Number(process.env.VOL_PORT || 3000);

async function start() {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('VOL_PORT 须为有效的端口号。');

  const server=createServer();
  let db;
  try {
    server.listen(port,host);
    await once(server,'listening');
    db=openDatabase();
    const {created,conflicts}=initializeLocalAccounts(db);
    makeServer({db,server,secure:false,origin:'',trustProxy:false});
    if (created.length) {
      console.log('已设置 '+created.length+' 个初始账号。以下密码仅在建号时显示。');
      for(const {account,temporary} of created)
        console.log(account.display_name+'　账号 '+account.username+'　随机初始密码 '+temporary);
    }
    if (conflicts.length) console.warn('以下部门的初始账号名已被占用：'+conflicts.join('、'));

    const url = 'http://'+host+':'+server.address().port+'/login';
    console.log('平台已启动 '+url);
    console.log('当前数据库 '+dbPath());
    console.log('请保留此窗口。按 Ctrl+C 可关闭平台。');
    if (process.platform==='win32'&&!process.argv.includes('--no-browser')) {
      execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},error=>{
        if (error) console.log('请在浏览器地址栏打开 '+url);
      });
    }
  } catch (error) {
    if (server.listening) await new Promise(resolve=>server.close(resolve));
    db?.close();
    if (error.code==='EADDRINUSE') {
      throw new Error('端口 '+port+' 已占用。若旧版平台仍在运行，请先关闭旧版启动窗口，再启动新版。');
    }
    throw error;
  }
}

start().catch(error=>{
  console.error('启动失败 '+error.message);
  process.exitCode=1;
});
