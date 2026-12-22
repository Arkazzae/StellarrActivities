import test from 'node:test'
import assert from 'node:assert/strict'
import {TYPES} from '../src/body.js'
import {library} from '../src/bay.js'
import {MAX_CELLS,PIPS,attach,cellPrice,cost,evolved,grow,pips,prices,used,value} from '../src/points.js'
import {issue,removeCell,stream,validGenome} from '../src/species.js'
import {packDesign,unpackDesign} from '../src/reef.js'

test('a plus buys exactly one pip and leaves every other trait alone',()=>{
  const rand=stream(17)
  for(let run=0;run<900;run++) {
    let genome=structuredClone(library[run%3].genome)
    for(let i=0;i<24;i++) {
      const n=Math.floor(rand()*genome.length),trait=Math.floor(rand()*TYPES.length),by=rand()<.65 ? 1 : -1
      const expected=pips(genome[n]),before=value(genome),cell=grow(genome[n],trait,by)
      expected[trait]+=by
      const total=expected.reduce((a,b)=>a+b)
      if(!cell) {
        assert(expected[trait]<0 || total<1 || total>PIPS)
        continue
      }
      genome=genome.with(n,cell)
      assert(validGenome(genome))
      assert.deepEqual(pips(cell),expected)
      assert.equal(value(genome)-before,by*prices[trait])
      // Every bought trait stays above the share it needs to work.
      assert(cell.genes.every((g,k)=>!expected[k] || k===4 || g>=10))
      if(rand()<.15 && genome.length<MAX_CELLS) genome=attach(genome,trait,n,rand()*6)
    }
  }
})

test('undoing a purchase refunds it, and a new cell costs more each time',()=>{
  const [nibbler]=library
  const once=grow(nibbler.genome[0],2,1),back=grow(once,2,-1)
  assert.equal(cost(nibbler,{genome:[back]}),0)
  let genome=nibbler.genome
  for(let n=2;n<=MAX_CELLS;n++) {
    const next=attach(genome,2,0,n)
    assert.equal(value(next)-value(genome),cellPrice(n)+prices[2])
    assert.equal(used(next.at(-1)),1)
    genome=next
  }
  assert.equal(attach(genome,2,0,0),null)
  const less=structuredClone(genome)
  removeCell(less,7)
  assert.equal(value(genome)-value(less),cellPrice(8)+prices[2])
})

test('wild lineages stay inside their budget and can live',()=>{
  const rand=stream(4)
  for(let i=0;i<90;i++) {
    const base=library[i%3],budget=5+Math.floor(rand()*100),d=evolved(base,budget,rand)
    assert.equal(issue(d),'')
    assert.equal(d.role,base.role)
    assert(cost(base,d)<=budget)
  }
})

test('the host reads the same price from the packed body',()=>{
  const rand=stream(8)
  for(let i=0;i<60;i++) {
    const parent=library[i%3],child=evolved(parent,30,rand)
    const sent=unpackDesign(JSON.parse(JSON.stringify(packDesign(child))))
    assert.equal(cost(parent,sent),cost(parent,child))
  }
})
