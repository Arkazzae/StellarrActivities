// Load-time validation. Frame-loop code must not call these on hot paths:
// data is validated once when it enters the engine.

export class EngineError extends Error {
  constructor(message        ) {
    super(message);
    this.name = 'EngineError';
  }
}

export function assert(condition         , message        )                    {
  if (!condition) throw new EngineError(message);
}

export function fail(message        )        {
  throw new EngineError(message);
}

export function assertFiniteArray(a                   , length        , what        )       {
  if (!a || a.length < length) fail(`${what}: expected ${length} numbers`);
  for (let i = 0; i < length; i++) if (!Number.isFinite(a[i])) fail(`${what}[${i}] is not finite`);
}
