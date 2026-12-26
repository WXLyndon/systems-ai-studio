// The Python file is the single source for the exercise and solved notebooks.
export function starter(source:string) {
  let indent:string|undefined
  const lines:string[]=[]
  for(const line of source.split('\n')) {
    const task=line.match(/^( *)# Task: (.+)$/)
    if(task) {
      if(indent!==undefined) throw new Error('Nested exercise')
      indent=task[1]
      lines.push(indent+'# TODO: '+task[2],indent+'raise NotImplementedError("TODO")')
    } else if(line.trim()==='# END') {
      if(indent===undefined || line!==indent+'# END') throw new Error('Unmatched exercise boundary')
      indent=undefined
    } else if(indent===undefined) lines.push(line)
    else if(line.startsWith('# %% ')) throw new Error('Exercise crosses cells')
  }
  if(indent!==undefined) throw new Error('Unclosed exercise')
  return lines.join('\n')
}
