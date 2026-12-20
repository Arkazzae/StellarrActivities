// Opaque colours packed in ImageData byte order. Interpolate red and
// blue together, using the byte between them for the fractional part.
const color = s => (0xff000000 | parseInt(s.slice(4),16)<<16 | parseInt(s.slice(2,4),16)<<8 | parseInt(s.slice(0,2),16))>>>0
export const palette = s => s.split(' ').map(color)

export function blend(a,b,t) {
  const v=(t*256+.5)|0, u=256-v
  const rb=((a&0xff00ff)*u+(b&0xff00ff)*v)>>>8
  const g=((a&0xff00)*u+(b&0xff00)*v)>>>8
  return (0xff000000 | (rb&0xff00ff) | (g&0xff00))>>>0
}
