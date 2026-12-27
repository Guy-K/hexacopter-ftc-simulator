# Hexacopter FTC Simulator

An interactive 3D hexacopter that loses a rotor and keeps flying. FTC stands for fault-tolerant control: the simulator works out which rotor has failed from the way the vehicle turns, tells that apart from a gust of wind, and shares the thrust among the rotors that still work.

It runs entirely in the browser: [open the simulator](https://hexacopter-flight-lab.lovable.app). The method comes from a 2026 paper; see [What it is based on](#what-it-is-based-on).

> A demonstration, not a validated flight model or flight software. The [limitations](#limitations) say where it departs from the paper and where it can be wrong.

## What you can do

- Click a rotor in the scene to cycle it through healthy, 50% and failed, or set any efficiency with its slider.
- Send a north, east or lateral gust, switch turbulence on, and change the wind intensity. The button of a gust is highlighted while it blows. Streaks of air in the 3D view show where the wind blows and how strongly, and weave in turbulence.
- Switch fault-tolerant control (FTC) off and compare the same failure without it.
- Start from a preset: Normal Hover, Wind Gust Only, Single Rotor Failure, Wind + Rotor Failure. The button of the preset you started stays highlighted until you start a paper case or reset.
- Fly one of the [four cases the paper simulates](#the-papers-cases).

The page shows the diagnosis, the residual as an arrow against the six rotor directions, the direction cosine and estimated loss for each rotor, the thrust each rotor is asked for and gives, and the attitude and altitude. Controls are on the left and the current state on the right, and both fit a 14-inch laptop without scrolling. On a phone a switch under the 3D view changes between the two. An (i) button beside a heading explains it. Green, amber and red always mean healthy, weakened and failed. Pause stops the simulated time, but you can still turn the camera. In a case from the paper, a timeline under the 3D view shows when the wind blows and when M1 stops. After a crash a notification says how to recover. It appears once for each crash, and goes away when you close it, reset, or repair the rotors.

A good first run: press **Single Rotor Failure** and watch the arrow settle on M1. Then press **Reset All**, switch **Fault-tolerant control** off, and set M5 to 0%: the vehicle crashes. With fault-tolerant control on it survives the same failure.

## What it is based on

The model, the fault diagnosis and the reallocation follow this paper:

> P. Otálora, M. Gil-Martínez, J. Rico-Azagra, S. Nájera and C. Elvira, "Control tolerante a fallos de actuadores en hexacópteros mediante análisis direccional de residuos en presencia de perturbaciones externas" (Actuator Fault-Tolerant Control in Hexacopters Based on Directional Residual Analysis Under External Disturbances), _Jornadas de Automática_, no. 47, 2026. [doi:10.17979/ja-cea.2026.47.13880](https://doi.org/10.17979/ja-cea.2026.47.13880). Published under CC BY-NC-SA 4.0.

It is an educational simulation modelled on the paper's control architecture, not a port of the authors' code. The four-step diagnosis (observer, direction cosines, latch, reallocation) comes from the paper, and so do the vehicle, observer and latch values in the first table below. The rigid-body physics is written for this project in TypeScript, and the controller gains and the wind are chosen so that the behaviour is easy to follow in a browser. The code was imported from an earlier repository by the same owner, so its first history is not here.

### How it works

1. A controller asks for a total thrust and three torques. The pseudoinverse of the allocation matrix turns those into six rotor forces.
2. An observer predicts how the vehicle should turn if every rotor gave what it was asked for.
3. The difference between that and the measured rates is the residual, a torque. When a rotor loses thrust, the residual points along that rotor's own direction.
4. The rotor whose direction is closest to the residual becomes the suspect, if the two are nearly parallel. Wind can make the residual just as large, but it is not expected to stay on one rotor's direction.
5. If the suspect stays aligned, the rotor is isolated. A large estimated loss can isolate after 25 aligned samples. A smaller loss waits for 60 aligned samples. The estimated loss is latched after 150 samples and can then only rise.
6. That rotor's column in the allocation matrix is scaled by one minus the estimated loss, and the forces are worked out again. Above a loss of 0.95 the rotor is commanded to zero, and its estimate is then kept. The [test result findings](#test-result-findings) record what this does in flight.

### Mapping the code to the article

Source comments cite the article section and equation implemented by each block. Where the demo departs from the article, the comment says so. The published headings are Section 2 for the model, Section 3 for the method, and Section 4 for the results.

| Article              | What it specifies                                                                                                                                                                                                                                         | Where the simulator implements it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §2.1, eqs. (1)–(2)   | Rigid-body altitude and attitude, with body gyroscopic coupling `−Ω × (JΩ)`. Rotor gyroscopic effects are left inside the external torque.                                                                                                                | `integratePlant` in [`src/sim/simulator.ts`](src/sim/simulator.ts). The plant uses `JΩ̇ = τ + τ_ext − Ω × (JΩ)`. A yaw drag is added because the paper model has none.                                                                                                                                                                                                                                                                                                                                                                     |
| §2.1, eqs. (3)–(4)   | Allocation matrix `B_n` from arm length `l`, rotor angles `γ_i = [2π/3, π, −2π/3, −π/3, 0, π/3]`, and yaw coefficients `c_i K_t / K_f`. Rotors 3, 4 and 6 spin clockwise.                                                                                 | `ROTOR_ANGLES`, `ROTOR_SPIN`, `KF`, `KT` in [`src/sim/constants.ts`](src/sim/constants.ts); `buildNominalAllocation` in [`src/sim/math.ts`](src/sim/math.ts). The mixer works in rotor force, so `K_f` and `K_t` enter only through their ratio.                                                                                                                                                                                                                                                                                          |
| §2.2, eqs. (5)–(7)   | Multiplicative loss `F_m = (I − Θ) F_s`, with `ε_i ∈ [0, 1]`. The paper also defines a step fault and a saturated ramp.                                                                                                                                   | `setRotorEfficiency` and the delivered thrust. The sliders set a constant efficiency. There is no timed ramp.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| §2.3                 | One fault at a time; rates and inertia known; wind not held on a rotor arm; a confirmed loss does not heal by itself.                                                                                                                                     | Diagnosis isolates one rotor. `Ω` and `J` are taken from the plant. Gust directions are aimed between the arm signatures. Restoring a rotor above 95% clears its estimate, which the paper’s irreversibility hypothesis does not allow.                                                                                                                                                                                                                                                                                                   |
| §3.1, eq. (8)        | Base attitude and altitude loops command `V_n = [u_f, τ_ctrl]`. Rotor forces are `F_s = B_n⁺ V_n`, then saturated. The paper uses PI+D with anti-windup and says the loop structure is not decisive.                                                      | `computeControl` and `allocate`. The loops here are PD plus a bounded integral, with an added position hold. Saturation and the iterative pseudoinverse mix are in `allocateWithSaturation`.                                                                                                                                                                                                                                                                                                                                              |
| §3.2, eq. (9)        | Angular-rate observer `Ω̂̇ = J⁻¹(τ_n,esp − Ω × (JΩ)) + L_obs(Ω − Ω̂)`, with the measured rate in the gyroscopic term.                                                                                                                                        | `updateObserverAndFdd`. `L_obs = 6 I`, as in §4.1. The same yaw drag used by the plant is added, which the article does not have, so a steady yaw rate is not read as a torque fault.                                                                                                                                                                                                                                                                                                                                                     |
| §3.2, eq. (10)       | Residual `r = τ_n,esp − (J Ω̂̇ + Ω × (JΩ))`.                                                                                                                                                                                                                | Same function. The yaw drag is added here too, which the article does not have. It cancels against the drag in eq. (9), so the residual is still `r = −J L_obs (Ω − Ω̂)`, as in the article. `τ_n,esp` is the torque of the nominal allocation applied to the saturated commands, matching the sentence after eq. (8).                                                                                                                                                                                                                     |
| §3.2, eqs. (11)–(13) | Detect when the residual projected onto the torque subspace exceeds `ε_thresh`. Isolate the rotor whose signature `τ_i = B_torque,i F_s,i` has the largest direction cosine, if that cosine clears a tolerance.                                           | `residualParallel`, `RESIDUAL_THRESHOLD` (`0.15`), `directionCosines`, and `COSINE_THRESHOLD` (`0.94`). The paper does not publish the cosine tolerance. Section 2.3 asks for sustained collinearity, so isolation waits for `ALIGN_SAMPLES` (`25`) aligned samples when the estimated loss is already above `ISOLATION_LOSS` (`0.62`), and for `ALIGN_HOLD_SAMPLES` (`60`) otherwise. The chart in [`src/components/simulator/ResidualChart.tsx`](src/components/simulator/ResidualChart.tsx) draws the six signatures and the residual. |
| §3.2, eqs. (14)–(15) | Instantaneous loss `ε_inst = \|r · B_torque,fault\| / (‖B_torque,fault‖² F_s,fault)`, first-order smoothing, then a latch after the filtered loss stays above `ε_min bloq` for `N_bloq` samples. After the latch, the estimate may rise and may not fall. | `estimatedLoss`, `FILTER_ALPHA` (`0.22`; the paper leaves `α` unpublished), `LATCH_THRESHOLD` (`0.15`), `LATCH_SAMPLES` (`150`). The loss uses the commanded force, but never less than the hover force, because the residual lags behind the command. The anti-reduction barrier starts only after that latch. Before the latch, the estimate of a rotor commanded to zero is kept, because the residual then says nothing about it. An estimate that falls back under 0.15 releases the isolation.                                      |
| §3.3, eqs. (16)–(17) | Reconfigure only the failed column, `B_r(:, i) = B_n(:, i) (1 − ε̂_i)`, then allocate with `B_r⁺`. The abstract’s aim is lateral-longitudinal stability.                                                                                                   | `currentAllocationMatrix` and `allocate`. The column scale is exactly `1 − ε̂`. The full wrench is used when that mix still delivers thrust, roll, and pitch. After M5 or M6 fails, the four-row mix saturates, so thrust, roll, and pitch are allocated first and yaw is corrected only in their nullspace. Once the column is cancelled, that rotor is commanded to zero so the residual does not keep a phantom torque. After an M1 failure the healthy thrusts settle between 1.47 N and 4.41 N.                                       |
| §4.1                 | `m = 1.5 kg`, `g = 9.81 m/s²`, `l = 0.25 m`, `J = diag(0.065, 0.065, 0.12)`, `K_f = 1.2×10⁻⁵`, `K_t = 3.0×10⁻⁷`, `Δt = 0.01 s`, `ε_thresh = 0.15`, `ε_min bloq = 0.15`, `N_bloq = 150`, `λ = 6`.                                                          | The same numbers in `constants.ts`. The loop in [`src/hooks/useSimulation.ts`](src/hooks/useSimulation.ts) steps at 0.01 s.                                                                                                                                                                                                                                                                                                                                                                                                               |
| §4.2, Cases 1–4      | Case 1: wind on `[3, 30] s`, no fault, pitch about `±1.2°`. Case 2: M1 stops at 3 s, `ε̂_1` reaches 1 within 5 s, roll about `−2.2°`. Case 3: the latch holds the diagnosis through later wind. Case 4: isolation waits until the wind ends at 30 s.       | The **Cases from the paper** buttons run these four timelines. Measured here: Case 1 estimates stay at zero and the tilt peaks at 6.7°. Case 2 isolates M1 at 3.29 s, `ε̂_1` stays at 0.95, and roll peaks at 14.0°. Case 3 keeps the M1 latch through the later wind. Case 4 isolates M1 at 30.65 s; the tilt peaks at 19.6°.                                                                                                                                                                                                             |
| §4.3 and §5          | Geometric isolation rejects unstructured wind. The latch and anti-reduction barrier keep a diagnosis through a later gust. If wind is already present when the fault starts, isolation can wait until the residual is free to realign.                    | Turbulence alone does not isolate a healthy rotor in the runs recorded below. Repeated gusts on top of turbulence can still name a healthy rotor, including at the default intensity 0.70. Case 3 keeps M1 latched through the later wind. Case 4 waits until the wind ends before isolating M1.                                                                                                                                                                                                                                          |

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

| Case | What happens                          | In the paper                                                         | Here                                           |
| ---- | ------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------- |
| 1    | Wind from 3 to 30 s, no failure       | No rotor is blamed. Pitch moves by about 1.2°.                       | No rotor is blamed. The tilt peaks at 6.7°.    |
| 2    | M1 stops at 3 s, no wind              | M1's loss is estimated at 1 within 5 s. Roll peaks at 2.2°.          | M1 is isolated at 3.29 s. Roll peaks at 14.0°. |
| 3    | M1 stops at 3 s, wind from 15 to 30 s | The latch holds M1 through the wind.                                 | The same.                                      |
| 4    | Wind from 3 to 30 s, M1 stops at 15 s | The wind hides the failure. M1 is isolated only once the wind stops. | The same: M1 is isolated at 30.65 s.           |

The order of events and the diagnosis match the paper, but the angles do not. The paper gives no strength or direction for its wind. Here the wind is a steady torque of 0.6 N·m, with a light push, that takes a second to build up and to die down. That strength was chosen so that case 4 goes as the paper describes: at 0.45 N·m the failure is found while the wind still blows.

### Chosen for this simulator

The paper gives no number for the first two, does not describe the next three, and does not have the last three.

| What                                             | Value here                                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| How closely the residual must match a rotor      | direction cosine of at least 0.94                                                                                                                      |
| Smoothing of the estimated loss                  | 0.22 per sample                                                                                                                                        |
| When a rotor counts as isolated                  | after 25 aligned samples if the estimated loss is already above 0.62, otherwise after 60 aligned samples. Both holds come before the 150-sample latch. |
| Wind                                             | three fixed gust directions that fade over 1.8 s, turbulence made of sine waves, and a steady wind for the paper's cases                               |
| Controller gains, drag and the 6.8 N rotor limit | see `simulator.ts` and `constants.ts`                                                                                                                  |
| Position hold                                    | the vehicle returns to the centre after a disturbance                                                                                                  |
| Repair                                           | setting a rotor to 95% or more clears its fault; the paper treats faults as permanent                                                                  |
| Unstable warning                                 | tilt above 0.48 rad (27.5°), or altitude below 0.7 m                                                                                                   |

### The three isolation constants

The paper isolates a rotor when the residual stays aligned with that rotor's signature. It does not publish how many samples count as sustained, or a loss level that separates a fault from wind. This simulator uses three constants for that decision. None of them is a value from the paper. The 150-sample latch remains the paper's irreversibility test.

| Constant             | Value              | What it does                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ALIGN_SAMPLES`      | 25 samples, 0.25 s | The residual must stay aligned with the same rotor for this many samples before isolation can start. The paper's §2.3 asks for sustained collinearity and gives no sample count. Twenty-five samples is long enough that the built-in gusts, aimed between the rotor signatures, do not isolate a healthy rotor.                                                                        |
| `ISOLATION_LOSS`     | 0.62               | If the aligned hold has reached 25 samples and the estimated loss is already above this value, the rotor is isolated. A stopped rotor reaches this estimate inside that shorter hold, so the failure is isolated in time to recover in still air. The number was placed above the loss that turbulence alone produced while staying aligned, and below the estimate of a stopped rotor. |
| `ALIGN_HOLD_SAMPLES` | 60 samples, 0.60 s | If the estimated loss is still at or below 0.62, isolation waits for this longer hold. A partial loss stays aligned and is isolated on this path. The longer hold is there because the turbulence in this demo can stay aligned for tens of samples while the estimated loss stays modest.                                                                                              |

Isolation uses the first rule that matches. After 25 aligned samples, a loss above 0.62 isolates the rotor. Otherwise the same alignment must last 60 samples. Before the 150-sample latch, an estimate that falls back to 0.15 or below releases the isolation. Another rotor must then complete its own hold before it is isolated.

### Test result findings

These findings are from running `src/sim/` and the project checks. They describe the simulator as it is now.

The automated checks cover lint, types, the unit tests, coverage, the production build, the browser tests, and mutation testing with a 70% gate.

The four paper cases still follow the published order. Case 1 names no rotor, and the tilt peaks at 6.7°. Case 2 isolates M1 at 3.29 s, and roll peaks at 14.0°. Case 3 keeps the M1 latch through the later wind. Case 4 isolates M1 at 30.65 s.

A quiet total failure is isolated, and with fault-tolerant control on the vehicle returns to hover. About 0.4 s after M1 stops, its estimated loss passes 0.95 and it is commanded to zero. The estimate then stays at 0.95 and the command at 0 N, before and after the latch.

An earlier version let that estimate fade before the latch. The stopped rotor was then commanded again, and the isolation could move straight to a healthy rotor. With M1 stopped in turbulence at intensity 1.3, 23 of 400 runs, started at different moments, crashed that way. The same 400 runs now have no crash and never name another rotor. Neither do 960 runs that stop each rotor in turbulence at intensities from 0.70 to 1.60. The tests fly one of the flights that used to go wrong.

The estimate of a partial loss is not exact. With M1 to M4 at 30% efficiency, a true loss of 0.70, it ends at about 0.60. With M5 or M6 at 30%, it ends at 0.96 and the rotor is cancelled. A rotor at 70% efficiency, a true loss of 0.30, ends near 0.30. M6 at 80% efficiency is isolated after 2.06 s. M1 to M5 at 80% are not isolated.

Repairing M1 0.4 s after it stops brings the isolated banner back for 0.14 s, because the alignment hold is not cleared. The banner then returns to nominal by itself.

The unstable warning starts at 27.5°. Case 2 peaks at 14° of roll and never shows that warning. With fault-tolerant control off and M2 stopped, the vehicle tilts to 26° and sinks, and the warning is up for 2.3 s of 20 s.

The page shows the wind intensity as a percentage, so 0.70 here is 70% there. In turbulence the banner shows "Residual rising — checking directional alignment" on any aligned sample. Over 40 s that state is up 14% of the time at intensity 0.70, with about two diagnosis changes a second, and 57% of the time at intensity 1.6, with about seven changes a second.

After M5 stops, the heading keeps turning: 195° after 20 s, 424° after 30 s, and 822° after 60 s. M6 turns the other way. After M1 to M4 the heading returns to within 0.1°.

Another check flew 200 gust patterns per intensity, with turbulence and a gust every 0.6 to 2 s. Those runs blamed a healthy rotor 3 times at intensity 0.70, 11 times at 0.80, 34 times at 1.00, and 51 times at 1.10. All of those false faults cleared by themselves. A smaller repeat at 0.70, with one gust schedule, found no false isolation, so the 3-in-200 result depends on when the gusts arrive.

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

| Path                                           | What it holds                                                                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/sim/`                                     | The vehicle, the controller, the diagnosis and the wind. Plain TypeScript with no React or 3D code, which the linter enforces.                   |
| `src/hooks/useSimulation.ts`                   | The loop: steps the simulation 100 times a second and updates the page 24 times a second.                                                        |
| `src/components/simulator/`                    | The page: 3D scene, controls, residual chart and readouts.                                                                                       |
| `src/routes/`, `src/server.ts`, `src/start.ts` | The TanStack Start app around it.                                                                                                                |
| `src/components/ui/`                           | shadcn/ui components from the Lovable template. Only `sonner.tsx`, for the crash notification, and `popover.tsx`, for the (i) buttons, are used. |
| `src/test/`                                    | Unit and component tests. `src/test/sim/` covers `src/sim/`.                                                                                     |
| `e2e/`                                         | Browser tests.                                                                                                                                   |

The page is built with React, Tailwind CSS and three.js, through React Three Fiber and drei.

This project is connected to [Lovable](https://lovable.dev/projects/6d01b281-f4cb-457b-b442-a13df32580f1). Changes made there are committed to `main`, and pushes to `main` show up there. Read [`AGENTS.md`](AGENTS.md) before rewriting any history.

## Quality gates

`bun run verify` runs the linter, the type check, the tests with coverage, and the build.

| Gate                | Tool                                                                                                                                                                                                                                                                                                                                                    | How to run it                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint and formatting | ESLint with Prettier. Warnings fail.                                                                                                                                                                                                                                                                                                                    | `bun run lint`. Fix formatting with `bun run format`. Once per clone, `git config core.hooksPath .githooks` runs the linter before each commit. |
| Types               | TypeScript, strict                                                                                                                                                                                                                                                                                                                                      | `bun run typecheck`                                                                                                                             |
| Tests               | Vitest and Testing Library. Tests do not call the network.                                                                                                                                                                                                                                                                                              | `bun run test`                                                                                                                                  |
| Coverage            | At least 80% of lines and 70% of branches. Generated files (`src/components/ui/`, `src/routeTree.gen.ts`) are left out.                                                                                                                                                                                                                                 | `bun run coverage`. The report is `coverage/index.html`.                                                                                        |
| Test strength       | Stryker, on `src/sim/`, mutation score at least 70%                                                                                                                                                                                                                                                                                                     | `bun run mutation`. The report is `reports/mutation/mutation.html`.                                                                             |
| Architecture        | An ESLint rule: `src/sim/` may only import its own files                                                                                                                                                                                                                                                                                                | `bun run lint`                                                                                                                                  |
| Browser             | Playwright, on a desktop, a phone and a 320 px screen, against the build and with every other host blocked. Also checks accessibility with axe, sideways scrolling, controls smaller than 44 px, and that the page fits a 14-inch laptop. In a laptop window under 640 px high, used with a mouse, the controls are 36 px high so that everything fits. | `bun run build`, `bunx playwright install chromium` once, then `bun run e2e`                                                                    |
| Dependencies        | `bun audit` fails on a known vulnerability of high severity. Dependabot opens weekly updates.                                                                                                                                                                                                                                                           | `bun run audit`                                                                                                                                 |
| CI                  | GitHub Actions runs all of the above on a pull request and on a push to `main`. The mutation tests take 25 to 30 minutes, so they have their own workflow, which only runs when `src/sim/`, its tests or their settings change. Dependency updates do not start it.                                                                                     | Open a pull request, or start it by hand.                                                                                                       |

## Limitations

These were measured by running `src/sim/` directly.

- **Equation (1) in the PDF prints an extra `1/m`.** That factor is dimensionally inconsistent if `u_f` is a force, so altitude uses `z̈ = −g + (R u_f)_z / m`. The simulator also integrates horizontal motion, which §2.1 does not model.
- **Some wind is still mistaken for a failed rotor.** Turbulence alone did not isolate a healthy rotor in the runs above. Repeated gusts on top of turbulence can, including at the default intensity 0.70. Before the latch that false fault can still clear when the estimate falls back under 0.15.
- **The three gusts were aimed between the rotor directions**, so on their own they never look like a fault. A gust whose torque lies exactly along a rotor's direction is told apart up to an intensity of 0.80. From 0.85 it is isolated for less than a second, then released before the 150-sample latch.
- **Losing M5 or M6 is harder than losing M1 to M4.** With FTC off, only M5 and M6 end in a crash. With FTC on, after M1 to M4 the heading returns to within 0.1°. After M5 or M6 the four-row mix saturates, and the vehicle keeps turning, about 195° in the first 20 s and about 822° after 60 s.
- **The tilt after a failure is larger than in the paper.** Losing M1 with FTC on peaks at 14.0° of roll here, against 2.2° in the paper. The worst case, M5, peaks at 25.3°. The unstable warning starts only above 27.5°, so that recovery tilt does not show the warning.
- **Small losses are uneven.** M1 to M5 at 80% are not isolated. M6 at 80% is isolated after about 2 s. A rotor at 70% is isolated. A rotor left at 30% efficiency is isolated, but its estimated loss ends at about 0.60 for M1 to M4 and 0.96 for M5 and M6, rather than the true 0.70.
- **One fault at a time.** As in the paper, the method assumes a single failed rotor.
- The model has no motor lag, sensor noise, rotor gyroscopic effects or ground effect.
