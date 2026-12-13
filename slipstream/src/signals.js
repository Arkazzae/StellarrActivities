// Follow match time, never an independent timer. Re-entering play after a
// pause mustn't repeat the last tick, start signal, or empty tank cue.
export function matchSignals() {
  let ball, phase, clock, fuel, extraTime, count
  return (match, play, countdown = match.countdown) => {
    const seconds = Math.ceil(match.time)
    const car = match.cars[match.localSlot ?? match.localTeam ?? 0]
    const live = match.phase === 'play'
    const sameRound = ball === match.ball
    if (match.phase === 'replay') {
      if (phase === 'goal') play('replay')
    } else if (!match.training) {
      if (match.overtime && extraTime === false) play('overtime')
      if (countdown !== count && /^[123]$/.test(countdown)) play('tick')
      if (live && ((sameRound && phase === 'ready') || (countdown === 'START!' && count !== countdown)))
        play('kickoff')
      if (sameRound && live && fuel > 0 && !car.boost && !car.demoTime) play('empty')
      if (live && !match.overtime && seconds <= 5 && seconds > 0 && clock > seconds) play('tick')
    }
    count = countdown
    ball = match.ball
    phase = match.phase
    clock = seconds
    fuel = car.boost
    extraTime = match.overtime
  }
}

export function gameSound(kit, dest, kind) {
  const { tone, hiss, knock, edge } = kit.cue(dest)
  switch (kind) {
    case 'empty':
      // Dry valve noise and a falling pair of clicks, distinct from a pickup.
      hiss(2370, 360, 0.21, 0.24)
      knock(1260, 815, 0.087, 0.68)
      edge(471, 395, 0.089, 0.102)
      edge(315, 262, 0.13, 0.086, 0.079)
      break
    case 'kickoff':
      edge(346, 392, 0.36, 0.087)
      tone(580, 587, 0.32, 0.071)
      hiss(3270, 801, 0.186, 0.117)
      break
    case 'tick':
      tone(875, 880, 0.21, 0.112)
      tone(1320, 1320, 0.147, 0.047)
      knock(2100, 2000, 0.064, 0.34)
      break
    case 'overtime':
      for (const [i, hz] of [196, 293.66, 369.99].entries())
        edge(hz * 0.97, hz, 1.17, 0.135, 0.071 * i, 0.045)
      break
    case 'replay':
      hiss(3890, 174, 0.4, 0.29, 0, 0.038)
      tone(235, 86, 0.294, 0.134)
      kit.cue(dest, 1, -0.75).hiss(370, 1756, 0.28, 0.22)
      kit.cue(dest, 1, 0.75).hiss(1940, 526, 0.35, 0.25, 0.086)
      break
  }
}
