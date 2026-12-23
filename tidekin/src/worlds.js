// What the player, or the host of a channel, can choose about the water.
export const REEF=31
export const sizes={reef:REEF,bayMap:160,seaMap:320,oceanMap:640}
export const mutations={rare:[.03,.12],normal:[.06,.3],often:[.15,.6]}
export const foods={scarce:.6,normal:1,rich:1.5}
export const fresh=()=>crypto.getRandomValues(new Uint32Array(1))[0]>>>8
export const standard=()=>({size:160,evolving:true,mutation:'normal',food:'normal',seed:fresh()})
export const valid=r=>!!r && Object.values(sizes).includes(r.size) && typeof r.evolving==='boolean' &&
  Object.hasOwn(mutations,r.mutation) && Object.hasOwn(foods,r.food) && Number.isSafeInteger(r.seed) && r.seed>=0 && r.seed<2**32
export const engine=r=>({radius:r.size,evolving:r.evolving,mutation:mutations[r.mutation][+r.evolving],food:foods[r.food]})
