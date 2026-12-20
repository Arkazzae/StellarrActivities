import {writeFileSync} from 'node:fs'
import {train} from '../src/training.js'
import {founders} from '../src/species.js'

const weights={}
for(const design of founders) {
  const run=train(design,2000)
  let result
  do {result=run.next()} while(!result.done)
  weights[design.id]=result.value
  const {before,after,episodes}=result.value
  console.log(design.id,episodes,before,after)
}
writeFileSync(new URL('../src/brains.json',import.meta.url),JSON.stringify(weights)+'\n')
