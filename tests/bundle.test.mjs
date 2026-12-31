import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'vite'

test('daily review keeps the three workshop lessons out of the initial production chunks',async()=>{
  const result=await build({configLoader:'runner',envDir:false,logLevel:'error',build:{write:false}})
  const chunks=[result].flat().flatMap(r=>r.output).filter(c=>c.type==='chunk')
  const byName=new Map(chunks.map(c=>[c.fileName,c]))
  // Follow static imports only. A shared chunk can also be part of startup.
  const initial=new Set(chunks.filter(c=>c.isEntry))
  assert.ok(initial.size)
  for(const chunk of initial) {
    for(const name of chunk.imports) if(byName.has(name)) initial.add(byName.get(name))
  }
  for(const path of ['/content/cs231n/l6/firstRun.ts',...[2,6,11].map(id=>'/content/cs231n/l'+id+'/workshop.ts')]) {
    const owners=chunks.filter(c=>c.moduleIds.some(module=>module.endsWith(path)))
    assert.ok(owners.length,'Missing '+path)
    for(const chunk of owners) assert.ok(!initial.has(chunk),path+' loaded by '+chunk.fileName)
  }
})
