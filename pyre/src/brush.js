// Brush shapes as a cell iterator, kept apart from what a tool does to each
// cell. Integer arithmetic only, so every browser visits the same cells.
                                                 

export const SHAPES                        = ['circle', 'square', 'triangle', 'ellipse'];

/** The ellipse brush is twice as wide as it is tall. */
export function shapeRadii(radius        , shape            )                   {
  return shape === 'ellipse' ? [radius, Math.max(1, Math.round(radius / 2))] : [radius, radius];
}

/** True when the offset (dx, dy) from the brush centre lies inside the shape. */
export function inShape(dx        , dy        , radius        , shape            ) {
  const [rx, ry] = shapeRadii(radius, shape);
  if (dx < -rx || dx > rx || dy < -ry || dy > ry) return false;
  switch (shape) {
    case 'square':
      return true;
    case 'circle':
      return dx * dx + dy * dy <= radius * radius;
    case 'ellipse':
      // dx²/rx² + dy²/ry² <= 1, multiplied out to stay in integers.
      return dx * dx * ry * ry + dy * dy * rx * rx <= rx * rx * ry * ry;
    case 'triangle':
      // Apex up: the half-width grows from 0 at the top row to r at the base.
      // |dx| <= r * (dy + r) / (2r)  ⇔  2·|dx| <= dy + r
      return 2 * Math.abs(dx) <= dy + radius;
  }
}

/** Visit every in-bounds cell of the shape centred at (cx, cy), row by row. */
export function shapeCells(cx        , cy        , radius        , shape            ,
  width        , height        , visit                                ) {
  const [rx, ry] = shapeRadii(radius, shape);
  for (let y = Math.max(0, cy - ry); y <= Math.min(height - 1, cy + ry); y++) {
    for (let x = Math.max(0, cx - rx); x <= Math.min(width - 1, cx + rx); x++) {
      if (inShape(x - cx, y - cy, radius, shape)) visit(x, y);
    }
  }
}
