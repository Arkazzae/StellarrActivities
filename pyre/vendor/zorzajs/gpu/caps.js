// Capability record derived from adapter features (ARCHITECTURE §5). Every
// optional feature in the table is requested when offered; none is required.

                       
                                                  
              
                                                 
                
                                                              
                
                                                                   
                          
                                                                                        
                      
                                                                                 
                       
                                                
                 
                       
                             
 

export const OPTIONAL_FEATURES                            = [
  'texture-compression-bc',
  'texture-compression-astc',
  'texture-compression-etc2',
  'timestamp-query',
  'rg11b10ufloat-renderable',
  'float32-filterable',
];

export function requestableFeatures(adapter            , disabled                    = [])                   {
  return OPTIONAL_FEATURES.filter(f => adapter.features.has(f) && !disabled.includes(f));
}

export function capsFromDevice(device           , adapter            )       {
  const f = device.features;
  const info = adapter.info;
  return {
    bc: f.has('texture-compression-bc'),
    astc: f.has('texture-compression-astc'),
    etc2: f.has('texture-compression-etc2'),
    timestampQuery: f.has('timestamp-query'),
    hdrCompact: f.has('rg11b10ufloat-renderable'),
    floatFilter: f.has('float32-filterable'),
    vendor: info?.vendor ?? '',
    architecture: info?.architecture ?? '',
    isFallbackAdapter: !!(info                                               )?.isFallbackAdapter,
  };
}
