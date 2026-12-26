# Hexacopter FTC Simulator

An interactive 3D hexacopter that loses a rotor and keeps flying. FTC stands for fault-tolerant control: the simulator works out which rotor has failed from the way the vehicle turns, tells that apart from a gust of wind, and shares the thrust among the rotors that still work.

It runs entirely in the browser: [open the simulator](https://hexacopter-flight-lab.lovable.app). The method comes from a 2026 paper; see [What it is based on](#what-it-is-based-on).

> A demonstration, not a validated flight model or flight software. The [limitations](#limitations) say where it departs from the paper and where it can be wrong.

## What you can do

- Click a rotor in the scene to cycle it through healthy, 50% and failed, or set any efficiency with its slider.
- Send a north, east or lateral gust, switch turbulence on, and change the wind intensity.
- Switch fault-tolerant control (FTC) off and compare the same failure without it.
- Start from a preset: Normal Hover, Wind Gust Only, Single Rotor Failure, Wind + Rotor Failure.
- Fly one of the [four cases the paper simulates](#the-papers-cases).

The page shows the diagnosis, the residual as an arrow against the six rotor directions, the direction cosine and estimated loss for each rotor, the thrust each rotor is asked for and gives, and the attitude and altitude.

A good first run: press **Single Rotor Failure** and watch the arrow settle on M1. Then press **Reset All**, press **FTC ON** to switch it off, and set M5 to 0%: the vehicle crashes. With FTC on it survives the same failure.

## What it is based on

The model, the fault diagnosis and the reallocation follow this paper:

> P. Otálora, M. Gil-Martínez, J. Rico-Azagra, S. Nájera and C. Elvira, "Control tolerante a fallos de actuadores en hexacópteros mediante análisis direccional de residuos en presencia de perturbaciones externas" (Actuator Fault-Tolerant Control in Hexacopters Based on Directional Residual Analysis Under External Disturbances), _Jornadas de Automática_, no. 47, 2026. [doi:10.17979/ja-cea.2026.47.13880](https://doi.org/10.17979/ja-cea.2026.47.13880). Published under CC BY-NC-SA 4.0.

It is an educational simulation modelled on the paper's control architecture, not a port of the authors' code. The four-step diagnosis (observer, direction cosines, latch, reallocation) comes from the paper, and so do the vehicle, observer and latch values in the first table below. The rigid-body physics is written for this project in TypeScript, and the controller gains and the wind are chosen so that the behaviour is easy to follow in a browser. The code was imported from an earlier repository by the same owner, so its first history is not here.

### How it works

1. A controller asks for a total thrust and three torques. The pseudoinverse of the allocation matrix turns those into six rotor forces.
2. An observer predicts how the vehicle should turn if every rotor gave what it was asked for.
3. The difference between that and the measured rates is the residual, a torque. When a rotor loses thrust, the residual points along that rotor's own direction.
4. The rotor whose direction is closest to the residual becomes the suspect, if the two are nearly parallel. Wind can make the residual just as large, but it is not expected to stay on one rotor's direction.
5. If the suspect stays the same, the rotor is isolated. Its estimated loss is latched after 150 samples and can then only rise.
6. That rotor's column in the allocation matrix is scaled down by the estimated loss, and the forces are worked out again.

### From the paper

| What                           | Value                                  | In the code                        |
| ------------------------------ | -------------------------------------- | ---------------------------------- |
| Mass, gravity, arm length      | 1.5 kg, 9.81 m/s², 0.25 m              | `MASS`, `GRAVITY`, `ARM_LENGTH`    |
| Inertia                        | diag(0.065, 0.065, 0.12) kg·m²         | `INERTIA`                          |
| Thrust and torque coefficients | 1.2 × 10⁻⁵ N/rpm², 3.0 × 10⁻⁷ N·m/rpm² | `KF`, `KT`                         |
| Rotor angles M1 to M6          | 120°, 180°, −120°, −60°, 0°, 60°       | `ROTOR_ANGLES`                     |
| Clockwise rotors               | M3, M4 and M6                          | `ROTOR_SPIN`                       |
| Time step                      | 0.01 s                                 | `DT`                               |
| Observer gain                  | 6                                      | `OBSERVER_GAIN`                    |
| Detection threshold            | 0.15 N·m                               | `RESIDUAL_THRESHOLD`               |
| Latch                          | loss above 0.15 for 150 samples        | `LATCH_THRESHOLD`, `LATCH_SAMPLES` |

The constants are in [`src/sim/constants.ts`](src/sim/constants.ts), and a test holds them to these values.

### The paper's cases

Section 4 of the paper simulates four cases. The buttons under **Cases from the paper** fly them at the same times, from hover and with FTC on.

| Case | What happens                          | In the paper                                                         | Here                                             |
| ---- | ------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------ |
| 1    | Wind from 3 to 30 s, no failure       | No rotor is blamed. Pitch moves by about 1.2°.                       | No rotor is blamed. The tilt peaks at 6.7°.      |
| 2    | M1 stops at 3 s, no wind              | M1's loss is estimated at 1 within 5 s. Roll peaks at 2.2°.          | M1 is isolated after 0.4 s. Roll peaks at 18.4°. |
| 3    | M1 stops at 3 s, wind from 15 to 30 s | The latch holds M1 through the wind.                                 | The same.                                        |
| 4    | Wind from 3 to 30 s, M1 stops at 15 s | The wind hides the failure. M1 is isolated only once the wind stops. | The same: M1 is isolated at 30.7 s.              |

The order of events and the diagnosis match the paper, but the angles do not. The paper gives no strength or direction for its wind. Here the wind is a steady torque of 0.6 N·m, with a light push, that takes a second to build up and to die down. That strength was chosen so that case 4 goes as the paper describes: at 0.45 N·m the failure is found while the wind still blows.

### Chosen for this simulator

The paper gives no number for the first two, does not describe the next three, and does not have the last two.

| What                                             | Value here                                                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| How closely the residual must match a rotor      | direction cosine of at least 0.94                                                                                        |
| Smoothing of the estimated loss                  | 0.22 per sample                                                                                                          |
| When a rotor counts as isolated                  | when its estimated loss, added up over the samples as the suspect, reaches 18. This is before the 150-sample latch.      |
| Wind                                             | three fixed gust directions that fade over 1.8 s, turbulence made of sine waves, and a steady wind for the paper's cases |
| Controller gains, drag and the 6.8 N rotor limit | see `simulator.ts` and `constants.ts`                                                                                    |
| Position hold                                    | the vehicle returns to the centre after a disturbance                                                                    |
| Repair                                           | setting a rotor to 95% or more clears its fault; the paper treats faults as permanent                                    |

## Run it

Requires [Bun](https://bun.sh) 1.4 or later, and Node 22.22.2 or later in the 22 line, 24.15 or later in the 24 line, or 26 and above. Use Bun to install: the locked versions are in `bun.lock`, which npm does not read.

```bash
bun install
bun run dev
```

The dev server prints its address. To build the app and serve that build on `http://127.0.0.1:4173`:

```bash
bun run build
bun run preview
```

The build is made for Cloudflare Workers. `scripts/preview.mjs` serves it from plain Node.

## Where things are

| Path                                           | What it holds                                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/sim/`                                     | The vehicle, the controller, the diagnosis and the wind. Plain TypeScript with no React or 3D code, which the linter enforces. |
| `src/hooks/useSimulation.ts`                   | The loop: steps the simulation 100 times a second and updates the page 24 times a second.                                      |
| `src/components/simulator/`                    | The page: 3D scene, controls, residual chart and readouts.                                                                     |
| `src/routes/`, `src/server.ts`, `src/start.ts` | The TanStack Start app around it.                                                                                              |
| `src/components/ui/`                           | shadcn/ui components from the Lovable template. The simulator does not use them.                                               |
| `src/test/`                                    | Unit and component tests. `src/test/sim/` covers `src/sim/`.                                                                   |
| `e2e/`                                         | Browser tests.                                                                                                                 |

The page is built with React, Tailwind CSS and three.js, through React Three Fiber and drei.

This project is connected to [Lovable](https://lovable.dev/projects/6d01b281-f4cb-457b-b442-a13df32580f1). Changes made there are committed to `main`, and pushes to `main` show up there. Read [`AGENTS.md`](AGENTS.md) before rewriting any history.

## Quality gates

`bun run verify` runs the linter, the type check, the tests with coverage, and the build.

| Gate                | Tool                                                                                                                                                                                                                                                                | How to run it                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint and formatting | ESLint with Prettier. Warnings fail.                                                                                                                                                                                                                                | `bun run lint`. Fix formatting with `bun run format`. Once per clone, `git config core.hooksPath .githooks` runs the linter before each commit. |
| Types               | TypeScript, strict                                                                                                                                                                                                                                                  | `bun run typecheck`                                                                                                                             |
| Tests               | Vitest and Testing Library. Tests do not call the network.                                                                                                                                                                                                          | `bun run test`                                                                                                                                  |
| Coverage            | At least 80% of lines and 70% of branches. Generated files (`src/components/ui/`, `src/routeTree.gen.ts`) are left out.                                                                                                                                             | `bun run coverage`. The report is `coverage/index.html`.                                                                                        |
| Test strength       | Stryker, on `src/sim/`, mutation score at least 70%                                                                                                                                                                                                                 | `bun run mutation`. The report is `reports/mutation/mutation.html`.                                                                             |
| Architecture        | An ESLint rule: `src/sim/` may only import its own files                                                                                                                                                                                                            | `bun run lint`                                                                                                                                  |
| Browser             | Playwright, on a desktop, a phone and a 320 px screen, against the build and with every other host blocked. Also checks accessibility with axe, sideways scrolling, and controls smaller than 44 px.                                                                | `bun run build`, `bunx playwright install chromium` once, then `bun run e2e`                                                                    |
| Dependencies        | `bun audit` fails on a known vulnerability of high severity. Dependabot opens weekly updates.                                                                                                                                                                       | `bun run audit`                                                                                                                                 |
| CI                  | GitHub Actions runs all of the above on a pull request and on a push to `main`. The mutation tests take about 20 minutes, so they have their own workflow, which only runs when `src/sim/`, its tests or their settings change. Dependency updates do not start it. | Open a pull request, or start it by hand.                                                                                                       |

## Limitations

These were measured by running `src/sim/` directly.

- **Some strong wind is still mistaken for a failed rotor.** Turbulence alone is told apart at every intensity. Repeated gusts on top of turbulence can isolate a healthy rotor from an intensity of about 0.85; the default is 0.70. The false fault stays until Reset All or a preset.
- **The three gusts were aimed between the rotor directions**, so on their own they never look like a fault. A gust whose residual lies exactly along a rotor's direction is told apart up to an intensity of 0.90, and taken for a fault from 1.00.
- **Losing M5 or M6 is harder than losing M1 to M4.** With FTC off, only M5 and M6 end in a crash. After any of the others the vehicle stays up, but tilts by 20° or more and sinks.
- **Heading is not held after a reallocation.** Only thrust, roll and pitch are kept, so the vehicle turns slowly.
- **The tilt after a failure is larger than in the paper.** Losing M1 with FTC on peaks at 18.4° of roll here, against 2.2° in the paper. The worst case, M5, peaks at 31.5°.
- **Small losses go unnoticed.** A rotor at 80% is not detected; at 70% it is.
- **One fault at a time.** As in the paper, the method assumes a single failed rotor.
- The model has no motor lag, sensor noise, rotor gyroscopic effects or ground effect.
