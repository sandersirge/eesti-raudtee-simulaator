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
- **H** (all hoides): vile. Vilemärgi juures tuleb vilet anda veidi enne märki või kuni 300 m pärast seda.
- **P**: vooluvõttur alla või üles. Tõstmine võtab 6 s ja langetamine 2,5 s. Veojõudu on ainult siis, kui vooluvõttur on juhtmel.
- **Tühik**: valvsusnupp. Kui sõidu ajal valvsust ei kinnitata, rakendab ohutusseade hädapiduri.
- **K**: kutsesignaal. Toimib ainult siis, kui rong seisab punase jaamafoori ees, millel on kutsesignaali tuli. Pärast seda kehtib kuni järgmise foorini piirkiirus 20 km/h.
- **M**: dispetšer automaatseks või käsitsi. Käsitsi režiimis seab **1** eesoleva jaamafoori juurest marsruudi otse, **2** kõrvalteele ja **0** tühistab selle.
- **V**: vaade kabiinist või rongi tagant.
- **N**: uus sõit.

Silumiseks: `?at=2600` paneb rongi esiotsa peateel sellele kaugusele (meetrites) ja `?view=cab` avab vaate kabiinist. `?airgap=1` lülitab õhkvahemiku näidiku sisse ja `?stall=60` jätab auto ülesõidule seisma (sekundites). Näide: `http://localhost:4200/?at=2900&view=cab&stall=999`.

## Porditud osad

- [x] Rongi dünaamika: veojõud, pidurite astmed, veeremine, vooluvõttur (`Train`)
- [x] Rada: lõigud, pöörmed, rööbasahelad, marsruudid, foorid, märgid ja pöörmete geomeetria (`Track`, `turnoutGeometry`). Vaates on kõverad teed, jaamade teised teed, haruliin, platvormid ja tupikute puhverpiirded.
- [x] Signalisatsioon, tsentraliseerimine, vedurifoor ja ALS (`BlockSignalling`, `Interlocking`, `TrainProtection`, `LinesideDisplay`). Vaates on foorid koos numbriplaatide ja kutsesignaali tuledega; paneelil on vedurifoor, lubatud kiiruse märk spidomeetril, järgmine foor, marsruut ja hoiatused.
- [x] Raudteeülesõit, õhkvahemik, neutraalsektsioon, rööpaäärsed märgid (`LevelCrossing`, `DriverDuties`). Vaates on kontaktvõrk mastidega, õhkvahemik ja neutraalsektsiooni isolaatorid, ülesõit tõkkepuude, fooride, tõkkefooride ja kinni jäänud autoga ning rööpaäärsed märgid. Vooluvõtturil tekib kaarlahendus, kui õhkvahemikku sõidetakse tõstetud vooluvõtturiga või neutraalsektsiooni veojõuga.
- [ ] Eesolev rong, juhuslikud sõidud, ilm
- [ ] Sõiduplaan, täpsus ja juhi hinne
- [ ] FLIRTi mudel, maastik, helid
