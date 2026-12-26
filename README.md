# Eesti Raudtee Simulaator (veeb)

Eesti raudtee simulaatori veebiversioon: Angular, TypeScript ja three.js. See on C++ / SFML simulaatori (`CLionProjects/EestiRaudteeSimulaator`) port. Simulatsiooni loogika tõstetakse üle osade kaupa koos testidega.

**Mängi brauseris: https://sandersirge.github.io/eesti-raudtee-simulaator/** (vaja on klaviatuuri).

## Ülesehitus

```
apps/
  web/                 Angulari rakendus: 3D-vaade (three.js), kangid, spidomeeter
  (api/)               hiljem: Node'i taustaserver (nt tulemuste tabel, sõiduplaanid)
packages/
  simulation/          simulatsiooni tuum: puhas TypeScript, ilma Angulari ja brauserita
```

- **`packages/simulation`** (`@raudtee/simulation`) on raamistikust sõltumatu. Seda saab kasutada nii brauseris kui ka hilisemas Node'i taustaserveris, näiteks sõidu tulemuse kontrollimiseks serveris. Testid on Vitestiga.
  - `RailwaySimulation` on üks sõit tervikuna: mõlemad rongid, foorid, tsentraliseerimine, ALS, ülesõit ja juhi kohustused. Juhuslikkus tuleb seemnest (`Random`), nii et sama seemnega sõitu saab korrata ka serveris.
  - Sõidu osad on eraldi moodulites ja näevad teineteisest vaid hädavajalikku: `Dispatcher` (jaama dispetšer), `TrafficDriver` (eesolev rong ja selle automaatne juht), `PantographSparks` (sädemed), `rail-network` (rongide teekond, suletud otsad, rööbasahelad), `TrainDoors`, `Passengers` ja `PassengerInfo` (uksed, reisijad ja reisijateinfo) ning `weather` (ilm, sademed ja rööbaste haardumine).
- **`apps/web`** on Angulari rakendus.
  - `simulation/SimulationService` hoiab kange, käitab `RailwaySimulation`it ja annab oleku signaalidena paneelidele.
  - `rendering/SceneRenderer` joonistab maailma three.js-iga. Stseen koosneb sõltumatutest kihtidest (`SceneLayer`): atmosfäär, maastik, rada, foorid, märgid, ülesõit, perroonid, rongid, esituled, vooluvõtturi kuma ja sademed. Iga kiht ehitatakse korra ja liigub siis sõidu kirjutuskaitstud vaate (`SceneView`) järgi, simulatsiooni sisemust nägemata. Kaadrisageduse nimel on kogu võrku katvad mudelid (rööpad, ballast, maapind, liiprid, kinnitused, mastid) jaotatud lõikudeks, mida joonistatakse ainult vaateväljas ja kaamerale piisavalt lähedal (`ChunkedInstances`), kõigi fooride läätsed on üks instantsitud mudel ja maastiku tipud on indekseeritud. `rendering/flirt/` on Stadler FLIRTi mudel (mõõdud, vagun, nina, haakeseadis), `rendering/cab-interior` juhipult ja `rendering/landscape/` maastik (mets, talud, paigutus, tükid).
  - `game/` on mänguekraan: `Game` paneb paneelid kokku, `GameLoop` käitab kaadreid, `key-bindings` on klahvide tabel ja `debug-options` loeb aadressi silumisvalikud.
  - `audio/SoundEffects` teeb sõidu järgi helid Web Audio API-ga: `generated-sounds` on koodis tehtud helid, `recordings` neid asendavad salvestused, `voices` vile, piiks ja korduvad helid ning `recorded-drive` FLIRTi veoajam kiiruse järgi.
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

Iga `main`-haru muudatuse järel käivitab GitHub Actions (`.github/workflows/pages.yml`) testid ja avaldab mängu GitHub Pagesis, kui need läbivad.

## Juhtimine

- **W** / **S**: jõuveokang üles või alla (OFF–MAX). Kange saab ka hiirega klõpsata.
- **E** / **D**: pidurikang tugevamaks või nõrgemaks (VABASTUS, B1–B3, HÄDA).
- **H** / **J** (all hoides): vile, kõrge või madal toon. Vile on salvestus päris kabiinist: nupu klõps, ventiil avaneb hetk hiljem, toon kõlab nii kaua, kui nuppu hoitakse, ja vaibub lahti lastes nagu salvestusel. Vilemärgi juures tuleb vilet anda veidi enne märki või kuni 300 m pärast seda.
- **O**: uksed. Seistes perrooni ääres avanevad uksed perrooni poolel; uuesti vajutades sulguvad. Kui uksed on lahti, on veojõud blokeeritud.
- **L**: kaugtuled sisse või välja.
- **B** (all hoida): liivatamine, kui rattad libisevad.
- **P**: vooluvõttur alla või üles. Tõstmine võtab 6 s ja langetamine 2,5 s. Veojõudu on ainult siis, kui vooluvõttur on juhtmel.
- **Tühik**: valvsusnupp. Kui sõidu ajal valvsust ei kinnitata, rakendab ohutusseade hädapiduri.
- **K**: kutsesignaal. Toimib ainult siis, kui rong seisab punase jaamafoori ees, millel on kutsesignaali tuli. Pärast seda kehtib kuni järgmise foorini piirkiirus 20 km/h.
- **M**: dispetšer automaatseks või käsitsi. Käsitsi režiimis seab **1** eesoleva jaamafoori juurest marsruudi otse, **2** kõrvalteele ja **0** tühistab selle.
- **V**: kabiini vahetus. Toimib ainult seisval rongil, kui jõuveokang on OFF asendis. Liinil tagasi pöörates pööratakse ka liini sõidusuund, kui eesolev rong pole liinil.
- **C**: vaade kabiinist või väljast.
- **Hiir**: väljas lohistamine pöörab kaamerat ümber rongi ja ratas suumib. Kabiinis lohistamine pöörab pead, ratas muudab vaatenurka ja topeltklõps vaatab jälle otse ette.
- **N**: uus juhuslik sõit.

Sõidul on sõiduplaan: väljumine lähtejaamast, peatus Laanemäe ooteplatvormil ja saabumine sihtjaama. Ekraani vasakus servas on sõiduplaan liinigraafikuna: peatused vahemaade järgi, iga peatuse graafikujärgsed ja tegelikud ajad ning rong liinil liikumas. Kui teine rong on samal liinil (mitte harul), on see graafikul helesinise märgiga ning graafiku all on kirjas, kui kaugel see on („Eesolev rong 1,4 km ees“, „Järgnev rong 600 m taga“ või „Vastutulev rong 800 m“). Peatuda tuleb esimese vaguni peatuskoha märgi juures ja väljuda mitte enne graafikut. Igas peatuses tuleb avada uksed, oodata, kuni reisijad on väljunud ja sisenenud, ning uksed sulgeda. Perroonil näeb ootavaid reisijaid: sisenejad kõnnivad lähima ukse juurde ja rongi, väljujad astuvad ustest perroonile ja kõnnivad perrooni otsa poole. Rongi automaatne reisijateinfo teatab pärast väljumist järgmise peatuse („Järgmine peatus: Laanemäe“) ja peatusesse jõudes selle nime, sihtjaamas ka lõpp-peatuse; iga teadaande eel kõlab gong ja tekst on ekraanil rohelises kastis. Sõit lõpeb, kui sihtjaamas on kõik reisijad väljunud. Sõidu lõpus annab hindeleht 100 punktist hinde. Punkte võtavad maha kokkupõrked, punase foori möödasõidud, vahele jäetud peatused, kiiruse ületamine, avamata uksed, perroonile jäänud reisijad, veojõu andmine avatud ustega, vile andmata jätmine, õhkvahemiku ja neutraalsektsiooni vead, ebatäpne peatumine ja hilinemine.

Iga sõit on juhuslik: lähtekoht (Näidisjaama või Metsaküla tee 1 või 2), ilm (selge, vine, pilves, udu, härmatis, vihm, lumesadu), kellaaeg (enamasti päeval, vahel hämaras või öösel), ajutine kiirusepiirang koos hoiatusega, eesoleva rongi tee ja seisuajad, õhkvahemiku näidik ning ülesõidule kinni jääv auto. Kõik see tuleb seemnest, mis on näha ülemisel ribal.

Silumiseks: `?seed=1234` kordab sõitu, `?scenario=0`…`3` valib lähtekoha ja `?plain=1` annab lihtsa näidissõidu ilma juhuslikkuseta. `?weather=fog` seab ilma (`clear`, `hazy`, `overcast`, `fog`, `frost`, `rain`, `snow`) ja `?hour=22` kellaaja, millal sõit algab. `?at=2600` paneb rongi esiotsa peateel sellele kaugusele (meetrites) ja `?view=cab` avab vaate kabiinist. `?airgap=1` lülitab õhkvahemiku näidiku sisse ja `?stall=60` jätab auto ülesõidule seisma (sekundites). `?score=1` näitab kohe hindelehte ja `?leaves=1` paneb liinile langenud lehtedega lõigud. Näide: `http://localhost:4200/?at=2900&view=cab&stall=999`.

## Porditud osad

- [x] Rongi dünaamika: veojõud, pidurite astmed, veeremine, vooluvõttur (`Train`)
- [x] Rada: lõigud, pöörmed, rööbasahelad, marsruudid, foorid, märgid ja pöörmete geomeetria (`Track`, `turnoutGeometry`). Vaates on kõverad teed, jaamade teised teed, haruliin ja platvormid. Rada on ruumiline: R65 rööpaprofiil, betoonliiprid kinnitustega ja tekstuuriga killustikpadi. Pöörmetel on hööveldatud tõkkerööpad, mis liiguvad koos pöördmehhanismiga, ühendusrööpad, rist koos tiibrööbastega, kontrarööpad, pikad liiprid, pöörmeajam ja pöörmenäidik. Tupikutes on rööbastest puhverpiirded must-valge talaga ja teetõkkenäidikuga.
- [x] Signalisatsioon, tsentraliseerimine, vedurifoor ja ALS (`BlockSignalling`, `Interlocking`, `TrainProtection`, `LinesideDisplay`). Vaates on foorid koos numbriplaatide ja kutsesignaali tuledega; paneelil on vedurifoor, lubatud kiiruse märk spidomeetril, järgmine foor, marsruut ja hoiatused. Kustunud foorituled on tumehallid, põlevad tuled heledama keskega. Paremal üleval on kolm kasti: järgmine foor koos näidu ja selle lubatud kiirusega (Vmax, pöörangul 40 km/h, kutsesignaaliga 20 km/h), järgmine kiirusemärk või ohtliku koha tahvel koos kiiruse ja kaugusega ning tegevus (vile, vooluvõttur alla või üles, veojõud välja) hoiatusmärgiga. Tegevuse kast ilmub märgi juures ja kaob, kui tegevus on tehtud. Alumised kastid libisevad sisse ja välja akna paremast servast.
- [x] Raudteeülesõit, õhkvahemik, neutraalsektsioon, rööpaäärsed märgid (`LevelCrossing`, `DriverDuties`). Vaates on kontaktvõrk mastidega, õhkvahemik ja neutraalsektsiooni suured sektsiooniisolaatorid, vooluvõtturi allalaskmise näidik reas ümarate tuledega, ülesõit (C++ mudeli järgi ruumiline: ajami kangiplaatide, vastukaalu ja tuledega tõkkepuud, varjestatud teefoorid ülesõidu nimesildiga, suunapostid, teekattemärgistus) tõkkefooride ja kinni jäänud autoga ning rööpaäärsed märgid. Vooluvõtturil tekib kaarlahendus, kui õhkvahemikku sõidetakse tõstetud vooluvõtturiga või neutraalsektsiooni veojõuga.
- [x] Eesolev rong, juhuslikud sõidud, ilm (`RailwaySimulation`, `Random`). Eesolev rong sõidab fooride järgi läbi Näidisjaama tee 1 või 2 kaudu haruliinile või Metsakülla, peatub ooteplatvormil ja ilmub hiljem uuesti. Vaates on mõlemad rongid, ilm (taevas, udu, valgus), ajutise piirangu hoiatustahvlid ja ohtliku koha märgid ning härmatisega vooluvõtturi sädemed.
- [x] Sõiduplaan, täpsus ja juhi hinne (`Timetable`, `scoreRun`). Ekraanil on kell, järgmine peatus koos väljumis- või saabumisajaga ning hilinemine. Sõit lõpeb, kui rong seisab sihtjaama platvormil. Siis näidatakse hindelehte: punktid, hinne, sõidu aeg ja pikkus ning iga viga koos mahaarvatud punktidega.
- [x] FLIRTi mudel, maastik, helid. Rong on kolmevaguniline Elroni FLIRT ninade, tulede, uste, pöördvankrite ja liigendatud vooluvõtturiga; ninade all on Scharfenbergi automaathaakeseadis (lõõtsaga tõmbevarras, juhtkoonuse ja lehtriga esiplaat, õhuühendused, kollase kaanega elektrikontaktide kast, lahtihaakimise hoob ja pidurivoolik); diiselrongil on katusel jahuti ja väljalasketoru. Juhtimiskangid liiguvad ekraanil sujuvalt. Kabiinis on juhipult kolme elava ekraaniga (sõiduplaan, järgmine foor, spidomeeter), rõhumõõturid, vedurifoor, märgutuled ja kangid. Maastikul on mets (kuused, männid, kased, lepad) koos raiesmike, põõsaste ja rohututtidega, talud, küla Metsaküla taga, kauge metsaserv ning jaamahooned ja ooteplatvormi ootekoda. Helid: kahetooniline vile, ülesõidu kell, ohutussüsteemi piiks (kord vedurifoori vahetumisel, korduvalt valvsuse kontrollil), hädapiduri sisin, uste avanemise toon ja sulgumise piiksumine koos ukseajamiga (salvestatud), FLIRTi veoajam ja sõidumüra päris kabiinisalvestusest (kiirendus ja elektriline pidurdus mängivad sealt, kus salvestatud rong oli sama kiirusega; vabajooksul ühtlase sõidu müra), kabiini kere tagant summutatud välishelid (iga rattapaari löögid pöörme teravikel ja ristmikul ning kõrvalteel aeg-ajalt südamikul rataste harja kriuksatus, vooluvõtturi sädemed ja kaarlahendus) ning vooluvõtturi liikumine. Brauser lubab heli alles pärast esimest klahvivajutust või klõpsu.

## Öö, vihm ja lumi

Kellaaeg muudab taevast, päikest ja valgust: koidikul ja õhtul on valgus soe, öösel on taevas tume ja nähtavus väiksem. Öösel valgustavad rongi esituled teed (lähi- või kaugtuled, **L**), valgusvihk paistab udus, vihmas ja lumes, ning perroonide laternad süttivad. Pimedas põlevad rongi salongis soojad tuled, mis paistavad akendest, ja juhikabiinis süttib pulditule. Vihmas langevad vihmatriibud ning maapind, ballast, katused ja perroonid on märjad ja tumedamad; lumesajus langevad helbed ning lumi katab maad, puid ja katuseid (härmas kerge kirme). Rööbaste pealispinnad jäävad läikivaks, sest rattad hoiavad need puhtana. Märgadel, härmas või lumistel rööbastel on haardumine väiksem ja muutub piki liini: rattad libisevad kiirendades ja pidurdades (ekraanil „RATTAD LIBISEVAD“), libisemiskaitse hoiab need haardumise piiril ja pidurdusteekond pikeneb. Hädapidur kasutab ka magnetrööpapidureid, mis haardumisest ei sõltu.

Sügisel (umbes igal kolmandal juhuslikul sõidul, mitte lume ega härmaga) on liinil mõni lõik, kus rööbastele on langenud lehed. Rattad pressivad need rööpa peale tumedaks libedaks kileks, millel on haardumist vaid umbes veerand tavalisest, märjana veel vähem. Lõigud on sõidu alguse teates („HOIATUS: lehed rööbastel“) ja rööbastel on näha lehti ning tumedat kilet. Arvesse läheb rongi see osa, mis lehtedel on. Liivatamine (**B**) puhub liiva rataste ette ja annab haardumise suures osas tagasi; liivakastidest jätkub umbes kaheks minutiks (ekraanil „LIIVATAMINE“ ja liiva hulk, vähese liiva korral hoiatus). Hädapidurdusel liivatab rong ise.

