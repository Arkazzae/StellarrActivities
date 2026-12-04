/// <reference path="./webgpu-constants.d.ts" />
// Device, canvas context and the single error channel of the engine.

import { capsFromDevice, requestableFeatures,           } from './caps.js';
import { EngineError } from '../core/assert.js';
import { requestAdapter, supportError } from './support.js';

                             
                                       
                                                                          
                                      
     
                                                                                                            
                                                            
     
                                      
 

                      
                               
                             
                                     
                                                       
                                                                                           
                                    
                      
                                      
                     
                    
                
                                                                       
                                                 
     
                                                                                                                 
                                                                                                                 
                                          
     
                                                       
 

/** Canvas configurations use the unorm format and can opt into this compatible view. */
export function srgbCanvasView(format                  )                   {
  return format === 'bgra8unorm' ? 'bgra8unorm-srgb' : 'rgba8unorm-srgb';
}

export async function createGpu(canvas                                     , options             = {}, srgbView = false)               {
  // The request checkSupport makes; no adapter throws an EngineError naming the reason (a fallback adapter starts).
  const result = await requestAdapter(options.powerPreference ?? 'high-performance');
  const adapter = result.adapter;
  if (!adapter) throw supportError(result);
  const features = requestableFeatures(adapter, options.disableFeatures);
  // Default device limits are far below the adapter's (ARCHITECTURE §14): ask for the
  // adapter's values on the limits large scenes hit. Bind group layouts stay within the
  // defaults (≤ 8 storage buffers per stage) so they never depend on this.
  const requiredLimits                         = {};
  for (const name of ['maxBufferSize', 'maxStorageBufferBindingSize', 'maxTextureDimension2D', 'maxTextureArrayLayers', 'maxUniformBufferBindingSize']         ) {
    requiredLimits[name] = adapter.limits[name];
  }
  const device = await adapter.requestDevice({ requiredFeatures: features, requiredLimits, label: 'zorza' });
  let context                  , format                  ;
  try {
    const target = canvas.getContext('webgpu')                           ;
    if (!target) throw new EngineError('Could not create a WebGPU canvas context.');
    context = target;
    format = navigator.gpu.getPreferredCanvasFormat();
    const config                         = { device, format, alphaMode: 'opaque' };
    if (srgbView) config.viewFormats = [srgbCanvasView(format)];
    context.configure(config);
  } catch (error) {
    device.destroy();
    throw error;
  }

  const report = (message        )       => {
    gpu.errorCount++;
    gpu.lastError = message;
    if (options.onError) options.onError(message);
    else console.error('[zorza gpu]', message);
  };
  const gpu      = {
    adapter, device, context, canvas, format,
    caps: capsFromDevice(device, adapter),
    errorCount: 0, lastError: '', lost: false,
    onUncapturedError: (e       ) => report((e                           ).error.message),
    onError: options.onError ?? null,
  };
  device.addEventListener('uncapturederror', gpu.onUncapturedError);
  device.lost.then(info => {
    gpu.lost = true;
    if (info.reason !== 'destroyed') report(`GPU device lost (${info.reason}): ${info.message}`);
  });
  return gpu;
}

/**
 * Lets go of the device the engine created: removes its listener, unconfigures the canvas (which
 * drops the context's reference to the device and its swap-chain textures) and destroys the device,
 * which frees whatever it still holds. Device loss through destroy() is not reported as an error.
 */
export function destroyGpu(gpu     )       {
  gpu.device.removeEventListener('uncapturederror', gpu.onUncapturedError);
  gpu.context.unconfigure();
  gpu.device.destroy();
}

/**
 * Runs `fn` inside validation + out-of-memory error scopes and throws the
 * first error. Load-time only: it allocates promises.
 */
export async function withErrorScope   (device           , what        , fn                      )             {
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  let value   ;
  try {
    value = await fn();
  } finally {
    const validation = await device.popErrorScope();
    const oom = await device.popErrorScope();
    const err = validation ?? oom;
    if (err) throw new EngineError(`${what}: ${err.message}`);
  }
  return value;
}
