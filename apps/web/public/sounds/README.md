# Salvestatud helid

Mäng teeb kõik helid koodis (`apps/web/src/app/audio/sound-effects.ts`). Siin olevad salvestused asendavad tehtud helid.

| Fail | Kasutus |
|---|---|
| `crossing_bell.ogg` | ülesõidu kell, mängib korduvalt, kui ülesõit hoiatab, ja on ülesõidule lähemal valjem |
| `horn_high.ogg` | vile kõrge toon (**H**): nupu klõps, ventiili viivitus, toon ja selle vaibumine |
| `horn_low.ogg` | vile madal toon (**J**), samamoodi |
| `vigilance_beep.ogg` | ohutussüsteemi piiks: lühike, kui vedurifoor vahetub; katkematu, kui valvsus ootab nuppu, ja vaibub pärast nupu vajutust |
| `turnout_clacks.ogg` | kuus rataste lööki pöörmel (0,5 s vahedega); iga rattapaar lööb üle pöörme teravike ja ristmiku südamiku, kabiinist kaugemal vaiksemalt |
| `turnout_scrape.ogg` | rataste harja kriiksumine pöörme kõrvalteel: mängib korra algusest lõpuni, kui rattapaar sõidab üle südamiku (juhuslikult umbes iga teine rattapaar, mitte kunagi kahte korraga) |

`crossing_bell.ogg` on neli tervet kellatsüklit (8 lööki, 5,02 s) projekti omaniku enda salvestusest Kassinurme raudteeülesõidul (6. september 2026). Lõik on filtreeritud alla 250 Hz tuule ja müra vastu ning kordumise kohas üle sulandatud. Sama fail on C++ simulaatori kaustas `assets/sounds`.

`horn_high.ogg` ja `horn_low.ogg` on lõigatud projekti omaniku antud salvestusest `pasun_ja_nupp.mp3` (8. detsember 2026): kabiinis vajutatakse kord kõrge, kord madala tooni nuppu. Mõlemast on võetud esimene vajutus koos nupu klõpsuga; alla 450 Hz (kõrge) ja 280 Hz (madal) on kabiini 50 Hz sumin välja filtreeritud ning mõlemal on sama võimendus, nii et toonide valjuse suhe on nagu salvestusel. Kõrge toon on peaaegu puhas 693 Hz, madal toon 374 Hz rikkalike ülemtoonidega. Nuppu hoides kordub tooni ühtlane osa (`loopStart`…`loopEnd` failis `sound-effects.ts`, kordumise koht on üle sulandatud), kordus lõpeb enne nupu tagasiklõpsu, nii et hoides klõps ei kordu; lahti lastes mängib alates `releaseAt` salvestatud tagasiklõps ja vaibumine. Madala tooni ühtlane osa enne tagasiklõpsu on lühike ja selle helikõrgus alles settib, seepärast on tema kordus kokku pandud kahest ühtlasest 374 Hz lõigust tagasiklõpsu eel ja järel, ühtlase valjusega ja faasis ühendatud, nii et hoitud toon ei vappu.

`vigilance_beep.ogg`, `turnout_clacks.ogg` ja `turnout_scrape.ogg` on lõigatud projekti omaniku enda kabiinivideost (9. detsember 2026, vaba kasutus). Piiks on 2438 Hz koos ülemtoonidega, kitsaste ribafiltritega rongimürast välja võetud. Failis on salvestatud piiksu algus (0,04 s) ja selle järel ühtlane toon (521 tervet võnget, `loopStart`…`loopEnd` failis `sound-effects.ts`), mis kordub ilma õmbluseta nii kaua, kui piiks kõlab; lõpus on veel 50 ms tooni, sest brauser võib ogg-faili lõpust mõne proovi ära lõigata. Kõik piiksud vaibuvad sama kiiresti kui salvestatud vile pärast ventiili sulgumist (ajakonstant 45 ms). Vaibudes langeb piiksu helikõrgus sujuvalt, nagu salvestusel: 75 ms jooksul 2438 Hz pealt umbes 1500 Hz peale. Löögid on videost, kus rong sõidab läbi jaama pöörmete; igaüks algab vahetult enne lööki ja vaibub kiiresti, nii et sõidumüra selle all ei jätku. Kriiksumine on üks terve kriuksatus pöörme kõrvalteel sõidust (0,97 s: järsk algus, krigin ja vaibumine), üle 1,5 kHz, kus rongi müra seda ei kata.

Lisa ainult salvestusi, mida tohib kasutada ja jagada, ning märgi siia allikas ja litsents.
