# Salvestatud helid

Mäng teeb kõik helid koodis (`apps/web/src/app/audio/sound-effects.ts`). Siin olevad salvestused asendavad tehtud helid.

| Fail | Kasutus |
|---|---|
| `crossing_bell.ogg` | ülesõidu kell, mängib korduvalt, kui ülesõit hoiatab, ja on ülesõidule lähemal valjem |
| `horn_high.ogg` | vile kõrge toon (**H**): nupu klõps, ventiili viivitus, toon ja selle vaibumine |
| `horn_low.ogg` | vile madal toon (**J**), samamoodi |

`crossing_bell.ogg` on neli tervet kellatsüklit (8 lööki, 5,02 s) projekti omaniku enda salvestusest Kassinurme raudteeülesõidul (6. september 2026). Lõik on filtreeritud alla 250 Hz tuule ja müra vastu ning kordumise kohas üle sulandatud. Sama fail on C++ simulaatori kaustas `assets/sounds`.

`horn_high.ogg` ja `horn_low.ogg` on lõigatud projekti omaniku antud salvestusest `pasun_ja_nupp.mp3` (8. detsember 2026): kabiinis vajutatakse kord kõrge, kord madala tooni nuppu. Mõlemast on võetud esimene vajutus koos nupu klõpsuga; alla 450 Hz (kõrge) ja 280 Hz (madal) on kabiini 50 Hz sumin välja filtreeritud ning mõlemal on sama võimendus, nii et toonide valjuse suhe on nagu salvestusel. Kõrge toon on peaaegu puhas 693 Hz, madal toon 374 Hz rikkalike ülemtoonidega. Nuppu hoides kordub tooni ühtlane osa (`loopStart`…`loopEnd` failis `sound-effects.ts`, kordumise koht on üle sulandatud), kordus lõpeb enne nupu tagasiklõpsu, nii et hoides klõps ei kordu; lahti lastes mängib alates `releaseAt` salvestatud tagasiklõps ja vaibumine. Madala tooni ühtlane osa enne tagasiklõpsu on lühike ja selle helikõrgus alles settib, seepärast on tema kordus kokku pandud kahest ühtlasest 374 Hz lõigust tagasiklõpsu eel ja järel, ühtlase valjusega ja faasis ühendatud, nii et hoitud toon ei vappu.

Lisa ainult salvestusi, mida tohib kasutada ja jagada, ning märgi siia allikas ja litsents.
