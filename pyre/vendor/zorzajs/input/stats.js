// Preallocated diagnostics record, updated by Input.beginFrame(). Numbers and
// booleans only, so reading or serialising it never touches the frame loop.

                             
                
                                                        
                 
                      
                                                               
                  
                                                                                                    
                  
                                                                              
                         
                                                                                 
                    
                         
                                                                    
                  
                         
                         
                  
                   
                   
                   
                   
                       
                                     
                 
                  
                       
                     
                      
                      
                      
                                                                      
                           
                                                                                                           
                
                  
 

export function createInputStats()             {
  return {
    frame: 0, events: 0, eventsTotal: 0, ignored: 0, dropped: 0, droppedSamples: 0, coalesced: 0, coalescedTotal: 0,
    samples: 0, queueHighWater: 0, activePointers: 0, touches: 0, gamepads: 0, keysHeld: 0,
    focused: false, visible: true, textFocused: false, claims: 0, locked: false, lockRequests: 0, lockErrors: 0,
    recordBytes: 0, recordFull: false, replayFrame: 0, replayMismatches: 0, cpuMs: 0, cpuMean: 0,
  };
}
