const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');

async function test() {
  const child = spawn(process.execPath,[require.resolve('../bridge/server.cjs'),'--dev'],{stdio:['ignore','pipe','inherit']});
  try {
    await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Không khởi động được bridge dev');})]);
    const base = 'http://127.0.0.1:19432/';
    const page = await (await fetch(base)).text();
    const code = page.match(/pair=([a-f0-9]{64})/)[1];
    const request = (route,key,origin='http://127.0.0.1:18937') => fetch(base+route,{
      method:'POST',headers:{origin,authorization:'Bearer '+key,'content-type':'application/json'},
      body:JSON.stringify({provider:'unknown'})
    });
    assert.equal((await request('status',code)).status,401);
    assert.equal((await request('pair',code,'https://example.org')).status,403);
    const pair = await request('pair',code);
    assert.equal(pair.status,200);
    const {key} = await pair.json();
    assert.equal((await request('pair',code)).status,401);
    assert.equal((await request('status',key)).status,200);
    assert.equal((await request('analyze',key)).status,422);
    assert.equal((await request('figma',key)).status,422);
    assert.equal((await request('disconnect',key)).status,200);
    assert.equal((await request('status',key)).status,401);
  } finally { child.kill(); }
}
test().then(()=>console.log('bridge ok')).catch(e=>{console.error(e);process.exitCode=1;});
