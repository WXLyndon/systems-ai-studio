import test from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import {lessons} from '../content/cs231n/lessons.ts'
import {notes,recall,samplingChecks} from '../content/cs231n/electives.ts'
import {contrast,sequenceScore} from '../frontend/electiveModel.ts'
import {readStudy,writeStudy} from '../frontend/progress.ts'

function close(x,y){
  assert.ok(Math.abs(x-y)<1e-12,`${x} vs ${y}`)
}

test('InfoNCE counts the positive once, including collapse and hard negatives',()=>{
  for(const k of [1,2,10]) for(const tau of [.1,.5,1]){
    for(const [angle,sim] of [[0,1],[60,.5],[90,0],[180,-1]]){
      const tied=contrast(angle,sim,k,tau)
      close(tied.positive,sim)
      close(tied.probability,1/(k+1))
      close(tied.loss,Math.log(k+1))
      for(const negative of [-1,.5,1]){
        const {probability,loss}=contrast(angle,negative,k,tau)
        const p=Math.exp(sim/tau)/(Math.exp(sim/tau)+k*Math.exp(negative/tau))
        close(probability,p)
        close(loss,-Math.log(p))
        assert.ok(loss>0 && probability>0 && probability<1)
      }
    }
  }
  assert.ok(contrast(45,.5,2,.1).loss<contrast(45,.5,2,1).loss)
  assert.ok(contrast(90,.5,2,.1).loss>contrast(90,.5,2,1).loss)
})

test('autoregressive likelihood and token log losses agree, including impossible sequences',()=>{
  for(const second of [.01,.5,1]){
    const {probability,nll}=sequenceScore(second)
    close(probability,second/5)
    close(nll,-Math.log(.8)-Math.log(second)-Math.log(.25))
  }
  assert.deepEqual(sequenceScore(0),{probability:0,nll:Infinity})
})

test('electives keep bilingual reading, sampling prompts and recall, with unchanged single-answer grading',()=>{
  function pair([en,zh]){
    assert.match(en,/[a-zA-Z]/)
    assert.match(zh,/\p{Script=Han}/u)
  }
  for(const [id,choices,correct] of [[12,['0','1','−1'],0],[13,['0.9','0.2','0.1'],1]]){
    const {quiz,task}=lessons.find(l=>l.id===id)
    assert.deepEqual(quiz.choices,choices)
    assert.equal(quiz.correct,correct)
    pair(task)
    pair(recall[id].front)
    pair(recall[id].back)
    assert.equal(notes[id].length,id===12?4:5)
    for(const {title,text,math} of notes[id]){
      pair(title)
      pair(text)
      if(math) katex.renderToString(math,{throwOnError:true,strict:'error'})
    }
  }
  assert.equal(samplingChecks.length,3)
  for(const {question,answer} of samplingChecks){pair(question);pair(answer)}
  const saved={lesson:12,tab:'review',language:'en',entries:{
    12:{answer:0,reviewed:true,note:'views'},13:{answer:1,lab:true},3:{l3Section:8,l3Known:[0,9]},5:{l5Section:6,l5Answers:{7:2}},
  }}
  assert.deepEqual(writeStudy(readStudy(saved)),saved)
})
