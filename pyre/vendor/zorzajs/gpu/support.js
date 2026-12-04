// What createEngine needs from the browser, and why it is missing when it is (docs/start/requirements.md).
// checkSupport makes the adapter request createEngine makes and createGpu throws the same messages, so
// the check and the start-up cannot disagree. Nothing here runs at module load.

import { EngineError } from '../core/assert.js';

/**
 * 'ok': a hardware adapter. 'fallback-adapter': only a software one; createEngine starts, slowly.
 * 'insecure-context': the page is not a secure context, so the browser hides WebGPU.
 * 'no-webgpu': navigator.gpu is missing. 'no-adapter': navigator.gpu offers no adapter.
 */
                                                                                                       

                                
                                                                                 
                              
                                
                                                                                     
                           
 

export const REQUIREMENTS_URL = 'https://github.com/Arkazzae/zorza.js/blob/main/docs/start/requirements.md#browser';

const MESSAGES                                         = {
  'ok': '',
  'fallback-adapter': 'The only WebGPU adapter is a software fallback: the game runs, but far slower than on a GPU. Hardware acceleration may be off in the browser settings, or the GPU or its driver blocklisted.',
  'insecure-context': 'This page is not a secure context, and browsers offer WebGPU only to secure ones. Serve it over https://, or from localhost while developing.',
  'no-webgpu': 'This browser does not offer WebGPU (navigator.gpu is missing): it may be too old, have WebGPU switched off, or not support WebGPU on this system yet. Use a current browser with WebGPU switched on.',
  'no-adapter': 'The browser offers WebGPU but no GPU adapter: hardware acceleration may be off, the GPU or its driver blocklisted, or the machine (a headless or virtual one) without a usable GPU. Turn hardware acceleration on in the browser settings and update the GPU driver.',
};

                                
                                
                                      
                                                                
                          
 

/** Classifies an adapter request on the given `navigator.gpu` and `isSecureContext` (the testable core). */
export async function requestAdapterFrom(gpu                 , secure                     , powerPreference                    )                         {
  // In an insecure context navigator.gpu is absent; with it present WebGPU works whatever the context says.
  if (!gpu) return { status: secure === false ? 'insecure-context' : 'no-webgpu', adapter: null, detail: '' };
  let adapter                   ;
  try {
    adapter = await gpu.requestAdapter({ powerPreference });
  } catch (e) {
    return { status: 'no-adapter', adapter: null, detail: e instanceof Error ? e.message : String(e) };
  }
  if (!adapter) return { status: 'no-adapter', adapter: null, detail: '' };
  // Read the way caps.ts reads it, so the status and engine.caps.isFallbackAdapter agree.
  const fallback = !!(adapter.info                                               )?.isFallbackAdapter;
  return { status: fallback ? 'fallback-adapter' : 'ok', adapter, detail: '' };
}

/** The adapter request createEngine makes, on this page's globals. */
export function requestAdapter(powerPreference                    )                         {
  const gpu = typeof navigator === 'undefined' ? undefined : navigator.gpu;
  return requestAdapterFrom(gpu, (globalThis                                 ).isSecureContext, powerPreference);
}

/** The text of a support status: what is missing and what to do. */
export function supportMessage(status              )         {
  return MESSAGES[status];
}

/** The EngineError createEngine throws when it gets no adapter. */
export function supportError(result               )              {
  const detail = result.detail ? ` (${result.detail})` : '';
  return new EngineError(`createEngine: ${MESSAGES[result.status]}${detail} See ${REQUIREMENTS_URL}`);
}

/**
 * Whether this browser can run the engine, and if not why: no secure context, no navigator.gpu, no
 * adapter, or only a software fallback adapter (which runs). Makes the adapter request createEngine
 * makes (`powerPreference` default 'high-performance') and lets the adapter go. Never throws.
 */
export async function checkSupport(options                                           = {})                         {
  const { status } = await requestAdapter(options.powerPreference ?? 'high-performance');
  return { supported: status === 'ok' || status === 'fallback-adapter', status, message: MESSAGES[status] };
}

/** True when createEngine can get an adapter here, a software fallback included (checkSupport tells them apart). */
export async function isWebGPUAvailable()                   {
  return (await checkSupport()).supported;
}
