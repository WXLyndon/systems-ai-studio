import assert from 'node:assert/strict'

// A numbered step may contain several executable cells. Check ALL of the
// downloaded code against the source, including checks omitted from the page.
export function checkNotebookSteps(cells,source) {
  const blocks=source.trim().split(/^# %% /m).slice(1)
  const steps=[]
  for(const cell of cells) {
    if(cell.cell_type==='markdown') {
      steps.push({title:cell.source,code:[],preview:[]})
      continue
    }
    assert.equal(cell.cell_type,'code')
    assert.ok(cell.source.trim())
    const hidden=/^# (Automatic checks|Notebook helpers) · /.test(cell.source)
    assert.equal(!!cell.metadata.jupyter?.source_hidden,hidden)
    if(hidden) assert.doesNotMatch(cell.source,/# TODO:|raise NotImplementedError/)
    const step=steps.at(-1)
    step.code.push(cell.source)
    if(!hidden) step.preview.push(cell.source)
  }
  assert.equal(steps.length,blocks.length)
  return steps.map(({title,code,preview},i)=>{
    const [heading,...lines]=blocks[i].split('\n')
    assert.ok(title.includes(heading))
    assert.equal(code.join('\n'),lines.join('\n').trim())
    return (source.includes('# TODO:')?preview:code).join('\n').trim()
  })
}
