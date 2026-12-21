# LyricoPhone

Een zelfstandige songwritingstudio voor dictafoonopnames, lyrics, tekstadvies, beat-oefeningen en akkoorden. De app is Nederlandstalig, met Engelse taalcontrole. De broncode staat los van portfolio- of presskit-repositories.

## Wat werkt

- **Voice memo → lyrics:** laad een M4A (Apple Dictafoon), MP3, WAV of een ander door je browser ondersteund audioformaat. Audio wordt lokaal naar 16 kHz mono omgezet. Gebruik Whisper Tiny, Base of Small in de browser, of optioneel Whisper Large v3 Turbo via Workers AI. Selecteer de taal handmatig. Base is de standaard voor snelle verwerking, Small is een zwaardere optie. Laad het lokale model desgewenst vooraf. Het eerste korte fragment (maximaal 12 seconden) verschijnt direct na herkenning; volgende fragmenten worden toegevoegd zonder woorden te herschrijven. Eerste lokale download kan groot zijn. Zangtranscriptie is geen gegarandeerd woordelijk resultaat; droge vocals zijn het duidelijkst. Korte herkenningsfragmenten worden waar mogelijk tot klinkende lyricregels samengevoegd op basis van pauzes en interpunctie; er worden geen woorden toegevoegd of verwijderd. De afzonderlijke originele transcriptie bewaart de volledige modeltekst, inclusief herhalingen, en blijft beschikbaar als je werklyrics wijzigt.
- **Engels:** na de transcriptie markeren lokale checks veel voorkomende fouten geel, met voorstel en uitleg. De optionele cloudreview analyseert context, formulering en songsecties. Met Cloud AI kun je bij het starten toestemming geven om na transcriptie ook de Engelse tekst te controleren. Geen tekst wordt automatisch vervangen. Slang, rijm, herhalingen en taalvarianten kunnen opzettelijk zijn; controleer suggesties altijd.
- **Songstructuur:** Intro, Verse, Pre-Chorus, Chorus, Bridge en Outro per regel, met tekstuele redenen. Kies eerst je genre (R&B, Pop, Funky, Mix of EDM), geef aan of je een beat uploadt, beschrijft of zonder beat werkt, en bevestig je richting. Vraag daarna structuuradvies; open **Structure Advice** voor een aparte bewerkbare songvolgorde met secties, redenen en regelverplaatsing. Pas het voorstel alleen bewust toe; geen sectie wordt automatisch toegewezen. Kopieer het concept of de bevestigde song naar Notities, met sectiekoppen en witregels. Bij een gewijzigde volgorde worden oude maatkoppelingen na bevestiging gewist. Structurele suggesties zijn niet gebaseerd op het horen van melodie of harmonie.
- **Lyrics tips:** bevestig genre en beatcontext, eventueel BPM, sfeer en thema. De coach geeft genrespecifieke tips. Met optionele Cloud AI kun je per regel vragen om natuurlijkere taal, flow, rijm, emotie of een hook, plus je eigen wens; alternatieven en redenen staan naast de originele tekst. De coach ontvangt geen beat-audio, alleen de opgegeven context.
- **Volledige song:** upload een mix als volledige song. Optionele lokale stereo-nadruk en grotere zoekbreedte in Cloud Whisper helpen bij herkenning, maar zangscheiding is niet gegarandeerd. Herken een regel op verzoek opnieuw via de originele of alternatieve mix (extra AI-verzoek; alleen na toestemming); accepteer nieuwe tekst desgewenst als werktekst. De ruwe transcriptie blijft behouden.
- **Beat & oefenen / Preview Full Song:** open een rustige, mobiele meezingweergave met alle werklyrics en secties, een bewegend telballetje, gemarkeerde woorden, automatisch scrollen en klikbare regels. Voor dezelfde opname gebruikt de oefenmodus originele segmenttijdstempels en laat instrumentale intro’s, tussenstukken en outro’s zonder actieve woorden zien. Een lokaal inhoudskenmerk identificeert dezelfde audio; oudere projecten zonder kenmerk kunnen op gelijke bestandsnaam én volledige duur terugvallen (duidelijk als waarschijnlijk gemarkeerd). Originele segmenten uit het transcriptarchief herstellen oude lyric-timing zonder werktekst te wijzigen. Een geïsoleerde aftelling aan het begin is een aparte cue, geen gezongen lyric; daarna blijft de app wachten op echte zangtiming. Voor een afwijkende intro is er een zichtbare synchronisatieknop (optionele cloudanalyse van maximaal 32s, uitsluitend na toestemming), plus Zang begint hier om de inzet handmatig te corrigeren. In volledige-songmodus worden de eerste 24s in kortere fragmenten herkend. Bij een andere instrumental kun je gelijklopende timing bevestigen of de zangstart instellen. Onzekere vroege of ongetimede woorden worden weergegeven maar niet automatisch gecued. De automatische oefenplanning gebruikt regellengte, maat en beschikbare beatduur, behoudt handmatige koppelingen waar mogelijk en wijzigt de werklyrics niet. Als handmatige timing conflicteert of de beat te kort is, verschijnt een waarschuwing. Upload optioneel instrumentale audio; anders werkt de metronoom. Pas de afspeelsnelheid (50–200%) en het oefen-BPM tijdens het afspelen aan; de mediasynchronisatie gebruikt het originele beat-BPM. Bij upload analyseert een lokale Web Worker eerst maximaal 180 seconden van de beat: bandgewogen transiënten, herhaling, pulscoherentie, accentpatronen in 3/4, 4/4 of 6/8 en eerste downbeat. De afspeel- en tempo-instellingen komen pas vrij nadat BPM, maat en starttel automatisch zijn ingesteld. Als een tempo of maat niet eenduidig is, wordt een duidelijke voorlopige instelling getoond; bij geen herkenbare puls is genre/beatbeschrijving het uitgangspunt. De analyse is een schatting en kan halve/dubbele tempi, pickups, complexe, wisselende of live maten verkeerd interpreteren. Bij 6/8 worden zes pulsen geteld. Geavanceerde instellingen: raster-BPM, tap tempo, downbeat, loop, handmatige timing. De timing van woorden en regels is bij benadering; dit is geen echte zanguitlijning. De app is responsive websoftware, nog geen native iOS/App Store-build.
- **Akkoorden:** selecteer de lyricregel, Songcoach → Akkoorden → woord → akkoord. Zie akkoordlabels boven woorden, gitaarvormen voor gangbare akkoorden, pianotoetsen, akkoordtonen/audition en een printbaar overzicht. Niet alle gitaarvoicings zijn beschikbaar; transpositie en capo zijn niet automatisch verwerkt.
- **Project:** originele transcriptie, werktekst, songrichting, akkoorden, secties en oefeninstellingen worden lokaal in de browser opgeslagen; download/importeer een `.lyricophone.json` om je project veilig te bewaren. Exporteer een tekstblad of print naar PDF. Audio wordt niet opgeslagen in het project of GitHub.

## Cloudflare Workers (aanbevolen)

De repository is voorzien van `package.json`, `wrangler.jsonc`, een Worker (`src/worker.js`), statische assets (`public/`) en tests. Geen API-keys of audiobestanden nodig.

1. Open Cloudflare Dashboard → **Workers & Pages** → **Create application** → maak een Worker via **Import a repository / Connect GitHub**.
2. Selecteer de repository `ilias195/LircyoPhone` en productiebranch `main`.
3. Root directory: `/` (repository-root). Build command: `npm run build`. Deploy command: `npx wrangler deploy`. Cloudflare installeert de npm-afhankelijkheden; de app heeft geen frontend-bundler nodig. Wrangler leest de statische map `public` uit `wrangler.jsonc`.
4. Open je toegekende `workers.dev`-URL. De lokale modus werkt zonder cloud-configuratie, inclusief transcriptie, Engelse basiscontrole, secties, maat en akkoorden. Bij het eerste gebruik worden het model en de runtime van de model-host/CDN gedownload.
5. Eventueel koppel je een eigen domein; Cloudflare Access kun je dan instellen zoals voor je muziekwebsite.

De bestaande Worker heet `lircyophone` (de appnaam op het scherm blijft LyricoPhone). De naam in `wrangler.jsonc` moet overeenkomen met die Worker. Controleer bij Settings → Builds dat de GitHub-koppeling actief is, met productiebranch `main` en automatische builds ingeschakeld. De productie-secrets worden in Cloudflare ingesteld, niet in Git; `keep_vars` behoudt dashboardvariabelen.

### Optioneel: nauwkeurigere Cloud AI (Whisper Large v3 Turbo + tekstcoach)

De AI-binding `AI` is al gedeclareerd. De API is **standaard gesloten**; die wordt uitsluitend bruikbaar bij een geldige, cryptografisch geverifieerde Cloudflare Access-sessie. Dit voorkomt dat een publiek gehoste app zomaar jouw AI-verbruik laat oplopen.

1. Configureer in Cloudflare Zero Trust een Access-applicatie die de gehele Worker-URL of het gekoppelde domein beschermt, met alleen de gewenste gebruikers/e-mails. Beveilig ook `/api/*`; voeg geen bypass-policy toe voor deze routes.
2. Voeg bij de Worker → Settings → Variables/Secrets de volgende variabelen toe. Gebruik je eigen waarden (deze worden niet in Git opgeslagen):
   - `TEAM_DOMAIN`: `https://<jouw-team>.cloudflareaccess.com` (exacte issuer van je Access-team, HTTPS).
   - `POLICY_AUD`: de Application Audience (AUD) Tag van jouw Access-applicatie.
3. Zet indien nodig Workers AI aan en controleer de `AI`-binding in de Worker. Deploy de variabelen; zorg dat wijzigingen bij toekomstige Git-deployments behouden blijven.
4. Open de URL als toegestane Access-gebruiker. LyricoPhone controleert `/api/status`; in de toolbar verschijnt **Lokale + Cloud AI** en in het modelmenu Cloud AI. Als het niet beschikbaar is, controleer de Access-policies en AUD/issuer.
5. Selecteer **Cloud AI · Whisper Large v3 Turbo** of druk op **AI-songcoach**. De app vraagt expliciet toestemming om respectievelijk de opname of actuele lyrics naar jouw Cloudflare Workers AI te sturen. Cloudflare AI kan gebruikskosten veroorzaken; bekijk de AI-prijzen en gebruikslimieten in jouw account. De app heeft geen audio-opslagserver. De verwerking is anders dan lokaal in de browser; controleer Cloudflare's actuele databeleid.

De Worker verwerkt audio in korte, geldig PCM-gecodeerde WAV-fragmenten, controleert het formaat en de maximale requestgrootte, valideert het Access-JWT (RS256/issuer/audience/expiry) en vereist same-origin POST-verzoeken. AI-review accepteert maximaal 22 lyricregels per verzoek en controleert exacte tekstfragmenten voordat de browser correcties toont. De browser stuurt lange reviews in batches van zes regels, toont de resultaten per batch en vraagt een bevestigde songrichting. Er staan geen credentials in de repo.

**Let op:** lokale en cloudmodellen kunnen gezongen woorden verkeerd herkennen. De app probeert geen onzekere lyrics te verzinnen ter vervanging van de originele opname. Een cloudsegment krijgt een extra check-indicator wanneer het model een relevante lage-confidence-waarde beschikbaar maakt. Niet iedere modeloutput bevat confidence of tijdcodes; controlemogelijkheden verschillen per model.

### Alleen Cloudflare Pages (statisch)

Je kunt ook Pages gebruiken met Framework preset **None**, build `npm run build`, output directory `public` en root `/`. De volledige lokale modus werkt; `/api/*` en optionele AI-review hebben de Worker-configuratie nodig. Voor alle functies is **Workers** de aanbevolen route.

## Lokaal ontwikkelen

```sh
npm install
npm run build
npm run dev
```

Open de URL die Wrangler toont. Zonder Access-variabelen is uitsluitend de lokale AI-modus actief. Voor statische ontwikkeling kun je ook `public/` via een lokale HTTP-server openen; de optionele Worker-API blijft dan uitgeschakeld. `npm test` gebruikt uitsluitend de ingebouwde Node test-runner en mockt AI-uitvoer. De tests controleren de kernlogica en de API-toegangscontrole; een browser en een echt Workers AI-account blijven nodig voor end-to-end audiotests.

## Officiële documentatie

- [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/)
- [Workers AI Whisper Large v3 Turbo](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/)
- [Workers AI JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/)
- [Cloudflare Access JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
- [Transformers.js](https://huggingface.co/docs/transformers.js)

## Privacy

Deze code wordt in een openbare repository geplaatst, maar **geen audio, persoonlijke lyrics, projectbestanden, Cloudflare-tokens of API-sleutels**. Vocale en beatbestanden worden niet automatisch geüpload. De lokale AI downloadt wel externe modelbestanden. Alleen de expliciet geactiveerde Cloud AI-modus verstuurt audio of lyrics naar je eigen Cloudflare Worker/Workers AI. Bewaar exports zelf; browseropslag kan gewist worden.
