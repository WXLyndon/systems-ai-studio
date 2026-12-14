import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {createServer as createVite} from 'vite'
import config from '../vite.config.ts'

test('dev proxy translates only same-origin requests and never serves the local data directory',async()=>{
  const root=await mkdtemp(join(tmpdir(),'studio-proxy-'))
  const requests=[]
  const api=createServer((req,res)=>{
    requests.push([req.headers.host,req.headers.origin,req.url])
    res.end('ok')
  })
  const prior=process.env.STUDIO_DEV_API_PORT
  let vite
  try {
    await mkdir(join(root,'local'))
    await writeFile(join(root,'local','private.txt'),'test data')
    api.listen(0,'127.0.0.1')
    await once(api,'listening')
    const port=String(api.address().port)
    process.env.STUDIO_DEV_API_PORT=port
    const {server}=config({command:'serve',mode:'development'})
    vite=await createVite({root,configFile:false,envDir:false,logLevel:'silent',
      server:{...server,port:0},optimizeDeps:{noDiscovery:true}})
    await vite.listen()
    const origin='http://127.0.0.1:'+vite.httpServer.address().port
    const url=origin+'/api/tutor?lesson=2'
    assert.equal(await (await fetch(url)).text(),'ok')
    assert.equal(await (await fetch(url,{method:'POST',headers:{origin}})).text(),'ok')
    for (const foreign of ['null','https://example.org','http://localhost:'+vite.httpServer.address().port]) {
      assert.equal((await fetch(url,{method:'POST',headers:{origin:foreign}})).status,404)
    }
    const target='127.0.0.1:'+port
    assert.deepEqual(requests,[[target,undefined,'/api/tutor?lesson=2'],[target,'http://'+target,'/api/tutor?lesson=2']])
    for (const suffix of ['','?raw']) {
      assert.equal((await fetch(origin+'/local/private.txt'+suffix)).status,403)
    }
  } finally {
    if (prior===undefined) delete process.env.STUDIO_DEV_API_PORT
    else process.env.STUDIO_DEV_API_PORT=prior
    await vite?.close()
    api.close()
    await rm(root,{recursive:true,force:true})
  }
})
