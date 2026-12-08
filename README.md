# Eesti Raudtee Simulaator (veeb)

Eesti raudtee simulaatori veebiversioon: Angular, TypeScript ja three.js. See on C++ / SFML simulaatori (`CLionProjects/EestiRaudteeSimulaator`) port. Simulatsiooni loogika tõstetakse üle osade kaupa koos testidega.

## Ülesehitus

```
apps/
  web/                 Angulari rakendus: 3D-vaade (three.js), kangid, spidomeeter
  (api/)               hiljem: Node'i taustaserver (nt tulemuste tabel, sõiduplaanid)
packages/
  simulation/          simulatsiooni tuum: puhas TypeScript, ilma Angulari ja brauserita
```

- **`packages/simulation`** (`@raudtee/simulation`) on raamistikust sõltumatu. Seda saab kasutada nii brauseris kui ka hilisemas Node'i taustaserveris, näiteks sõidu tulemuse kontrollimiseks serveris. Testid on Vitestiga.
- **`apps/web`** on Angulari rakendus.
  - `simulation/SimulationService` käitab simulatsiooni ja annab oleku signaalidena paneelidele.
  - `rendering/SceneRenderer` joonistab maailma three.js-iga.
  - `hud/` on paneelide komponendid.
- Taustaserveri lisamine: loo `apps/api` (nt NestJS või Express) ja lisa see juurkataloogi `package.json` faili `workspaces` loendisse. Simulatsiooni tuuma saab sealt importida kui `@raudtee/simulation`.

## Käsud

```
npm install
npm start           # arendusserver: http://localhost:4200
npm test            # simulatsiooni ja rakenduse testid
npm run test:sim    # ainult simulatsiooni tuuma testid
npm run build       # tootmisversioon kausta dist/web
```

## Juhtimine

- **W** / **S**: jõuveokang üles või alla (OFF–MAX). Kange saab ka hiirega klõpsata.
- **E** / **D**: pidurikang tugevamaks või nõrgemaks (VABASTUS, B1–B3, HÄDA).
- **P**: vooluvõttur alla või üles. Tõstmine võtab 6 s ja langetamine 2,5 s. Veojõudu on ainult siis, kui vooluvõttur on juhtmel.
- **V**: vaade kabiinist või rongi tagant.
- **N**: uus sõit.

## Porditud osad

- [x] Rongi dünaamika: veojõud, pidurite astmed, veeremine, vooluvõttur (`Train`)
- [ ] Rada, jaamad, pöörmed ja marsruudid
- [ ] Signalisatsioon, tsentraliseerimine, vedurifoor ja ALS
- [ ] Raudteeülesõit, õhkvahemik, neutraalsektsioon, rööpaäärsed märgid
- [ ] Eesolev rong, juhuslikud sõidud, ilm
- [ ] Sõiduplaan, täpsus ja juhi hinne
- [ ] FLIRTi mudel, maastik, helid
