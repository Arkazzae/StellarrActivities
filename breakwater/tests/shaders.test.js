import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { sites } from '../src/sites.js'
import { handFinish, paint, quay, sea, sky } from '../src/shaders.js'
import { flameHook } from '../src/flames.js'
import { jetHook } from '../src/torch.js'
import { fieldHook } from '../src/field-visuals.js'
import { underground } from '../src/undercroft.js'

// The parser Zorza.js runs over every hook when a scene is created. A shader
// it refuses would otherwise show up only in a browser with a GPU.
const inside = path => import(new URL('../node_modules/zorzajs/dist/src/render/'+path,import.meta.url))
const [{checkHookDesc},{HOOK_ENGINE_NAMES}] = [await inside('hooks.js'),await inside('hook-engine-names.js')]
const names = new Set(HOOK_ENGINE_NAMES)
const check = hook => assert.doesNotThrow(()=>checkHookDesc(hook,names),hook.name)

for (const site of Object.values(sites)) test('Zorza accepts the ground, sea and masonry of '+site.title,()=>{
  const world = new World(64,64)
  world.site = site
  for (const hook of [quay(world),sea(site),paint(world),paint(world,true)]) check(hook)
})

test('Zorza accepts the shaders every map shares',()=>{
  for (const hook of [sky,handFinish,flameHook,jetHook,fieldHook,underground]) check(hook)
})
