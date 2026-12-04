// Pipelines, shader modules and layouts behind one cache keyed by stable
// strings. Everything is created during load: engine start-up, and each scene
// build (beginLoad/endLoad), which compiles the variants its materials need
// and awaits them before the scene exists. freeze() marks the first frame;
// any creation after it outside a scene build is counted as a late compile
// (a bug to fix, since it means a hitch during gameplay).

import { EngineError } from '../core/assert.js';

                                
                             
                                                       
                                                             
                                                           
                                                                    
                  
                                                                                             
                  
                                                                                  
                        
                        
                                                            
                                   
 

export function createPipelineCache(device           )                {
  return {
    device,
    shaderModules: new Map(), bindGroupLayouts: new Map(), pipelineLayouts: new Map(), renderPipelines: new Map(),
    frozen: false, loading: 0, lateCreations: 0, pipelineCount: 0, checks: [],
  };
}

/**
 * Creates a shader module. Pipelines can be created from it at once, so their compilation is not
 * held up by the compilation report; the report is checked by shaderChecks, which fails loudly on
 * errors (with line numbers) at load time.
 */
export function shaderModule(cache               , key        , code        )                  {
  const hit = cache.shaderModules.get(key);
  if (hit) return hit;
  if (cache.frozen && cache.loading === 0) cache.lateCreations++;
  const module = cache.device.createShaderModule({ label: key, code });
  cache.shaderModules.set(key, module);
  const check = module.getCompilationInfo().then(info => {
    const errors = info.messages.filter(m => m.type === 'error');
    if (errors.length > 0) {
      const lines = code.split('\n');
      const text = errors.map(m => `${key}:${m.lineNum}:${m.linePos} ${m.message}\n  ${lines[m.lineNum - 1] ?? ''}`).join('\n');
      throw new EngineError(`WGSL compilation failed:\n${text}`);
    }
  });
  check.catch(() => {}); // reported by shaderChecks
  cache.checks.push(check);
  return module;
}

/** Waits for the compilation reports of the modules created so far; throws the first module's errors. Load time. */
export async function shaderChecks(cache               )                {
  await Promise.all(cache.checks.splice(0));
}

export function bindGroupLayout(cache               , key        , entries                           )                     {
  let layout = cache.bindGroupLayouts.get(key);
  if (!layout) {
    layout = cache.device.createBindGroupLayout({ label: key, entries });
    cache.bindGroupLayouts.set(key, layout);
  }
  return layout;
}

export function pipelineLayout(cache               , key        , layouts                      )                    {
  let layout = cache.pipelineLayouts.get(key);
  if (!layout) {
    layout = cache.device.createPipelineLayout({ label: key, bindGroupLayouts: layouts });
    cache.pipelineLayouts.set(key, layout);
  }
  return layout;
}

/** Asynchronous creation so the driver compiles off the main thread during load. */
export function renderPipeline(cache               , key        , desc                             )                             {
  let p = cache.renderPipelines.get(key);
  if (!p) {
    if (cache.frozen && cache.loading === 0) cache.lateCreations++;
    cache.pipelineCount++;
    p = cache.device.createRenderPipelineAsync({ ...desc, label: key }).catch((e         ) => {
      throw new EngineError(`pipeline ${key}: ${e instanceof Error ? e.message : String(e)}`);
    });
    cache.renderPipelines.set(key, p);
  }
  return p;
}

export function freeze(cache               )       {
  cache.frozen = true;
}

/** A scene build starts: what it creates is load work. */
export function beginLoad(cache               )       {
  cache.loading++;
}

export function endLoad(cache               )       {
  cache.loading--;
}
