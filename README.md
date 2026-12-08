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
  - `RailwaySimulation` on üks sõit tervikuna: mõlemad rongid, foorid, tsentraliseerimine, ALS, dispetšer, ülesõit ja juhi kohustused. Juhuslikkus tuleb seemnest (`Random`), nii et sama seemnega sõitu saab korrata ka serveris.
- **`apps/web`** on Angulari rakendus.
  - `simulation/SimulationService` hoiab kange, käitab `RailwaySimulation`it ja annab oleku signaalidena paneelidele.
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
- **V**: kabiini vahetus. Toimib ainult seisval rongil, kui jõuveokang on OFF asendis. Liinil tagasi pöörates pööratakse ka liini sõidusuund, kui eesolev rong pole liinil.
- **C**: vaade kabiinist või rongi tagant.
- **N**: uus juhuslik sõit.

Sõidul on sõiduplaan: väljumine lähtejaamast, peatus Laanemäe ooteplatvormil ja saabumine sihtjaama. Peatuda tuleb esimese vaguni peatuskoha märgi juures ja väljuda mitte enne graafikut. Sõidu lõpus annab hindeleht 100 punktist hinde. Punkte võtavad maha kokkupõrked, punase foori möödasõidud, vahele jäetud peatused, kiiruse ületamine, vile andmata jätmine, õhkvahemiku ja neutraalsektsiooni vead, ebatäpne peatumine ja hilinemine.

Iga sõit on juhuslik: lähtekoht (Näidisjaama või Metsaküla tee 1 või 2), ilm (selge, vine, pilves, udu, härmatis), ajutine kiirusepiirang koos hoiatusega, eesoleva rongi tee ja seisuajad, õhkvahemiku näidik ning ülesõidule kinni jääv auto. Kõik see tuleb seemnest, mis on näha ülemisel ribal.

Silumiseks: `?seed=1234` kordab sõitu, `?scenario=0`…`3` valib lähtekoha ja `?plain=1` annab lihtsa näidissõidu ilma juhuslikkuseta. `?weather=fog` seab ilma (`clear`, `hazy`, `overcast`, `fog`, `frost`). `?at=2600` paneb rongi esiotsa peateel sellele kaugusele (meetrites) ja `?view=cab` avab vaate kabiinist. `?airgap=1` lülitab õhkvahemiku näidiku sisse ja `?stall=60` jätab auto ülesõidule seisma (sekundites). `?score=1` näitab kohe hindelehte. Näide: `http://localhost:4200/?at=2900&view=cab&stall=999`.

## Porditud osad

- [x] Rongi dünaamika: veojõud, pidurite astmed, veeremine, vooluvõttur (`Train`)
- [x] Rada: lõigud, pöörmed, rööbasahelad, marsruudid, foorid, märgid ja pöörmete geomeetria (`Track`, `turnoutGeometry`). Vaates on kõverad teed, jaamade teised teed, haruliin, platvormid ja tupikute puhverpiirded.
- [x] Signalisatsioon, tsentraliseerimine, vedurifoor ja ALS (`BlockSignalling`, `Interlocking`, `TrainProtection`, `LinesideDisplay`). Vaates on foorid koos numbriplaatide ja kutsesignaali tuledega; paneelil on vedurifoor, lubatud kiiruse märk spidomeetril, järgmine foor, marsruut ja hoiatused.
- [x] Raudteeülesõit, õhkvahemik, neutraalsektsioon, rööpaäärsed märgid (`LevelCrossing`, `DriverDuties`). Vaates on kontaktvõrk mastidega, õhkvahemik ja neutraalsektsiooni isolaatorid, ülesõit tõkkepuude, fooride, tõkkefooride ja kinni jäänud autoga ning rööpaäärsed märgid. Vooluvõtturil tekib kaarlahendus, kui õhkvahemikku sõidetakse tõstetud vooluvõtturiga või neutraalsektsiooni veojõuga.
- [x] Eesolev rong, juhuslikud sõidud, ilm (`RailwaySimulation`, `Random`). Eesolev rong sõidab fooride järgi läbi Näidisjaama tee 1 või 2 kaudu haruliinile või Metsakülla, peatub ooteplatvormil ja ilmub hiljem uuesti. Vaates on mõlemad rongid, ilm (taevas, udu, valgus), ajutise piirangu hoiatustahvlid ja ohtliku koha märgid ning härmatisega vooluvõtturi sädemed.
- [x] Sõiduplaan, täpsus ja juhi hinne (`Timetable`, `scoreRun`). Ekraanil on kell, järgmine peatus koos väljumis- või saabumisajaga ning hilinemine. Sõit lõpeb, kui rong seisab sihtjaama platvormil. Siis näidatakse hindelehte: punktid, hinne, sõidu aeg ja pikkus ning iga viga koos mahaarvatud punktidega.
- [ ] FLIRTi mudel, maastik, helid
