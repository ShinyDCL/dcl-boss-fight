import { AudioSource, engine, Entity, Transform } from '@dcl/sdk/ecs'

import { ATK, ATTACKS } from '../../shared/attacks'
import { Phase } from '../../shared/schemas'
import { dropping } from '../player/drop'
import { currentPlace } from './places'
import { party, serverNow } from '../sync'

/**
 * The music. In the lobby its calmer part (lobby_loop.ogg: the groove, 16 bars) over and over. From the start of the
 * way into the arena (src/client/player/drop.ts) the build-up (arena_intro.ogg) once, then the fight's part (arena_loop.ogg:
 * the drop, 8 bars) over and over from the moment the fight's opening slam's paws come down (worked out from when the
 * server says the fight starts: the build-up cut short if it is still on, or its quiet last bar held on in silence if
 * it is over; straight away for anyone in the arena without a way in), on through the victory till the lobby's takes
 * over. All cut on the beat at 125 bpm: the build-up ends where the fight's loop starts, and each loop's end runs into
 * its start.
 *
 * All three are straight cuts (no fades, no change of level) from the original track, midnight_perimeter.mp3 (44.1 kHz
 * stereo), at these samples of it as ffmpeg decodes it (seconds rounded):
 * - lobby_loop.ogg: from sample 679401 (15.406 s), 1354752 samples long (30.72 s, 16 bars)
 * - arena_intro.ogg: from sample 2118825 (48.046 s), 592768 samples long (13.44 s, 7 bars)
 * - arena_loop.ogg: from sample 2711529 (61.486 s), 677376 samples long (15.36 s, 8 bars)
 * Encoded as Ogg Vorbis at quality 4 (about 128 kbps), e.g.:
 *   ffmpeg -i midnight_perimeter.mp3 -af "atrim=start_sample=679401:end_sample=2034153,asetpts=PTS-STARTPTS"
 *     -c:a libvorbis -q:a 4 lobby_loop.ogg
 */

const SOUNDS = 'assets/scene/sounds/'
/** how loud the arena's music is and the lobby's (quieter), how long the build-up is (ms: 7 bars at 125 bpm), and
 * how long after it ended the loop starts anyway if the fight's start is still not known */
const MUSIC = { volume: 0.4, lobbyVolume: 0.3, introMs: 13440, waitMs: 8000 }

let lobby: Entity
let intro: Entity
let loop: Entity
/** whether the lobby's loop is on, when the build-up started (0: not playing), and whether the fight's loop is on */
let lobbyOn = false
let introAt = 0
let looping = false

/** Starts (from the beginning) or stops one (the SDK's helpers: a hand-set `playing` can be dropped as unchanged). */
function play(e: Entity, on: boolean) {
  if (on) AudioSource.playSound(e, AudioSource.get(e).audioClipUrl)
  else AudioSource.stopSound(e)
}

/** When the fight's opening slam's paws first come down (server ms; shared/attacks.ts ATTACKS.opener, src/server/
 * server.ts startFight: its first attack ATTACKS.firstMs after the fight starts, at goAt), or 0 not known yet. */
function firstSlamAt() {
  const p = party()
  if (!p || p.phase < Phase.INTRO || !p.goAt) return 0
  return p.goAt + ATTACKS.firstMs + ATK.slam.rise + ATK.slam.down
}

function stopArena() {
  if (introAt) play(intro, false)
  if (looping) play(loop, false)
  introAt = 0
  looping = false
}

function track(clip: string, repeat: boolean, volume: number) {
  const e = engine.addEntity()
  // (an AudioSource plays only on an entity with a Transform, global or not)
  Transform.create(e)
  AudioSource.create(e, { audioClipUrl: SOUNDS + clip, playing: false, loop: repeat, volume, global: true })
  return e
}

export function setupMusic() {
  lobby = track('lobby_loop.ogg', true, MUSIC.lobbyVolume)
  intro = track('arena_intro.ogg', false, MUSIC.volume)
  loop = track('arena_loop.ogg', true, MUSIC.volume)
  engine.addSystem(function musicSystem() {
    const inArena = currentPlace() === 'arena' || dropping()
    if (inArena === lobbyOn) {
      lobbyOn = !inArena
      play(lobby, lobbyOn)
    }
    if (!inArena) {
      stopArena()
      return
    }
    if (!introAt && !looping) {
      if (dropping()) {
        introAt = Date.now()
        play(intro, true)
      } else {
        looping = true
        play(loop, true)
      }
      return
    }
    if (!introAt || looping) return
    const slam = firstSlamAt()
    if ((slam && serverNow() >= slam) || (!slam && Date.now() >= introAt + MUSIC.introMs + MUSIC.waitMs)) {
      play(intro, false)
      introAt = 0
      looping = true
      play(loop, true)
    }
  })
}
