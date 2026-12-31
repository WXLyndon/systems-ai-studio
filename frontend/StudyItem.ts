import { createContext, useContext, useId, useLayoutEffect, useState } from 'react'
import type { LiveMaterial, MaterialKind } from './liveMaterial'
import type { Pair } from '../content/cs231n/lessons'

export type StudyItem = {kind:'quiz'|'card'|'lab'|'assignment'|'notice'|'recap'; index:number; label:Pair; text:string; revealed?:boolean}
export const ItemContext = createContext<(item?:StudyItem)=>void>(()=>{})

export const MaterialContext = createContext<LiveMaterial|null>(null)
export const ClearSelectionContext = createContext<(example?:string)=>void>(()=>{})

// Keyed code versions and bridge topics can disappear within the same study item.
export function useClearSelectionOnUnmount() {
  const clear=useContext(ClearSelectionContext)
  useLayoutEffect(()=>clear,[clear])
}

// Only public lesson material belongs here. Each visible example owns one slot.
export function useMaterial(text:string|undefined,kind:MaterialKind='example',bridgeTopic?:number) {
  const material=useContext(MaterialContext)
  const [key]=useState(()=>Symbol())
  useLayoutEffect(()=>{ material?.set(key,text,kind,bridgeTopic) },[material,key,text,kind,bridgeTopic])
  useLayoutEffect(()=>()=>{ material?.set(key) },[material,key])
}

// Mark the independently changing region with data-example={id}. Its readouts
// can change or unmount while the rest of the study item stays visible.
export function useDynamicExample(text:string|undefined,displayState?:string,kind:MaterialKind='example') {
  const id=useId()
  const clear=useContext(ClearSelectionContext)
  useLayoutEffect(()=>()=>clear(id),[clear,id,text,displayState])
  useMaterial(text,kind)
  return id
}

// Publish what the reader actually shows, including navigation via retry,
// grading and next/previous buttons. Never include solutions or user answers.
export function useStudyItem(kind:StudyItem['kind'], index:number, content:Pair, options:readonly string[]=[], revealed=false) {
  const publish=useContext(ItemContext)
  const numbered = kind==='quiz'?['Question','题目']:['Card','复习卡']
  const named = kind==='lab' || kind==='assignment' || kind==='recap'
  const [en,zh] = named ? content : kind==='notice'
    ? ['Previous single-question result','旧版单题结果']
    : numbered.map(label=>label+' '+(index+1))
  const text = [en+' / '+zh,...(named?[]:content),...options].join('\n')
  useLayoutEffect(()=>{publish({kind,index,label:[en,zh],text,revealed})},[publish,kind,index,en,zh,text,revealed])
  useLayoutEffect(()=>()=>publish(),[publish])
}
