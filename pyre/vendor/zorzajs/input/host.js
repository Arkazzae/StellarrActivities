// The parts of the DOM the input module touches, as structural types, so the
// module runs unchanged against the browser, against the fakes in
// test/input/, or with no DOM at all (replay, servers, tools).

                                            

                                 
                                                                                                        
                                                                                                        
 

                                                                                                                          

                            
                                                 
 

                                                     
                                    
                                              
                                                  
                                                                                        
                                                                        
                                       
                                       
                                                   
                                     
                             
 

                                                           
                                        
                                       
                                    
                                   
                       
                           
 

                                                    
                                     
 

                                                                                        

                             
                                                                              
                                                                      
 

                              
                         
                      
                              
                           
                             
                                   
                                                 
                                                 
                                                   
 

                                
                                                
 

                                                                                          
                                                                                 

/** Fields read from Pointer Events (a superset of what fakes must provide). */
                                   
                             
                               
                               
                           
                           
                              
                              
                          
                           
                             
                          
                          
                          
                          
                           
                             
                              
                             
                            
                             
                            
                                
                                                     
                          
 

                               
                        
                        
                            
                                 
                             
                              
                             
                            
                             
                            
                          
 

                                 
                          
                          
                           
                             
                             
                             
                            
                          
 

/** Element-like objects that may be DOM controls (see isUiTarget). */
                                                         

/**
 * Focused elements that own the keyboard instead of the game, and pointer targets
 * inside the input element that belong to the page's own UI. `data-input-ui` marks
 * any other element (a custom widget) as UI.
 */
export const DEFAULT_UI_SELECTOR =
  'input,textarea,select,button,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[data-input-ui]';

/** True when `target` is, or sits inside, an element matching `selector`. */
export function isUiTarget(target         , selector        )          {
  if (target === null || typeof target !== 'object') return false;
  const c = target           ;
  if (typeof c.closest !== 'function') return false;
  try {
    return c.closest(selector) !== null;
  } catch {
    return false;
  }
}
