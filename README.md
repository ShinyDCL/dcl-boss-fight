# Megapaw: The Final Boss

A multiplayer boss fight for Decentraland: gather a party in the lobby, launch into the arena and take down
**Megapaw**, a giant rave panda dancing on a keyboard dance floor in the sky.

Published as a World at `megapaw.dcl.eth`.

## Gameplay

Step onto the **launch pad** to join a party; when its countdown runs out, the party drops into the arena. Everyone in
the lobby sees the countdown, which is longer the more players are in the lobby when it starts. Up to 9 parties can
fight at once.

Megapaw chases a random player and attacks all the time. Its health grows with the party's size.

| Phase | Starts at | What happens |
|---|---|---|
| 1 | full health | Hit it with your skills |
| 2 | 2/3 health | A bubble shield blocks all damage until the party destroys **three red hearts** round the floor |
| 3 | 1/3 health | It calls a **horde** of evil keycaps and is immune until they are all taken out |

Each player has **100 HP**. At 0 HP, or after falling off or through the floor, you're knocked out for 5 s. **Jump
pads** on the floor launch you into the air.

## Player skills

Press a skill's number key to aim at the floor, click to cast.

| Key | Skill | Damage | Cooldown |
|---|---|---|---|
| 1 | **Shockwave** | 80 | 4 s |
| 2 | **Lightning** | 130 | 9 s |
| 3 | **Spikes** | 330 | 14 s |
| 4 | **Shield**: a bubble that blocks hits for 4 s | – | 20 s |

## Boss attacks

Every warning on the floor is red. The fight opens with slams; after that, every attack comes up before any repeats.

| Attack | What happens | Damage |
|---|---|---|
| **Slam** | Paws slam down in front of it or out to its sides | 30 |
| **Key collapse** | The keyboard falls apart in patterns; falling through knocks you out | knockout |
| **Walls of lightning** | Walls sweep across the floor; jump over them | 20 |
| **Glitter** | Stars burst in waves on red circles | 15 |
| **Disco** | It spins, throwing bouncing disco balls | 25 |
| **Bombs** | Disco balls blow up where they land | 35 |
| **Glitch** (phases 2–3) | It splits into three copies that burst | 20 |

In phases 2 and 3, **tornadoes** sometimes come with an attack: they don't hurt but slow you down.

## Assets

| Asset | Origin |
|---|---|
| 3D models and most textures | Generated from code in Blender by this project's [asset pipeline](asset_pipeline/README.md) |
| Lightning bolts, Shockwave burst, smoke (`fx_bolts.png`, `asset_pipeline/lib/fx_burst.png`, `p_smoke_cloud.png`) | Generated with ChatGPT, then cut out and resized |
| Music (`assets/scene/sounds/`) | Generated with Gemini, then cut into loops for the lobby, the intro and the fight |

## Running it

Open this folder in the [Creator Hub](https://decentraland.org/download/creator-hub) and press **Preview**, or run:

```
npm install
npm run start
```

The scene uses Decentraland's **Multiplayer Server** (`@dcl/sdk@auth-server`); the preview starts a local one.

## Project layout

| Path | What |
|---|---|
| `src/server/` | The server: parties, the fight, the boss's attacks |
| `src/client/` | What each player sees and does (`world/`, `lobby/`, `floor/`, `boss/`, `player/`) |
| `src/shared/` | Rules and tuning both sides use (`fight.ts`, `attacks.ts`) |
| `src/ui/` | Screen UI: its parts, `parts/` the pieces they share, `drivers/` what fills them in, `panels/` the ones with a row per player, `palette.ts` the look |
| `asset_pipeline/` | Generates the 3D models and textures |
| `assets/scene/` | The built models, textures, sounds and scene composite |

## License

[MIT](LICENSE). Some assets are AI-generated (see [Assets](#assets)).
