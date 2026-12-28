# DirectDrop 0.1

P2P webový prototyp pro odesílání libovolného souboru mezi dvěma zařízeními.
Soubory se neposílají na Vercel ani Redis. Signalizace ukládá jen SDP a náhodné
přístupové tokeny s platností 30 minut. WebRTC DataChannel je šifrovaný (DTLS).
Po připojení je přenos obousměrný, jeden soubor současně.

## Vyzkoušení na počítači (bez závislostí)

Potřebuješ Node.js 20+ a pro příjem Chrome nebo Edge.

    npm run dev

Otevři http://localhost:3000 ve dvou samostatných kartách.
V první vytvoř místnost a kód vlož do druhé. Vyber soubor, na druhé kartě
potvrď příjem a zvol místo uložení. Lokální signalizace běží v RAM.
Pro skutečný přenos mezi vzdálenými počítači použij veřejné HTTPS nasazení.

## Vercel

1. Nahraj obsah této složky do vlastního GitHub repozitáře.
2. Vytvoř Redis databázi na Upstash a získej REST URL a REST token.
3. Na Vercelu importuj repo, Framework Preset nastav na Other.
   Výstupní složka je public (viz vercel.json).
4. V Settings / Environment Variables přidej UPSTASH_REDIS_REST_URL a
   UPSTASH_REDIS_REST_TOKEN. Token nevkládej do klientského kódu ani GitHubu.
5. Nasaď projekt a otevři jeho HTTPS adresu na obou počítačích.

Room API vyžaduje na Vercelu Redis, protože serverless instance nesdílejí RAM.
Upstash přijímá pouze signalizaci, nikoli souborová data. Zohledni kvóty hostingu
a Redis; veřejné nasazení pro cizí lidi by mělo mít rate limiting a ochranu proti zneužití.

## Limity prototypu

- Dvě zařízení na místnost, jeden přenos současně, další soubory postupně.
- Pro příjem je vyžadováno File System Access API (Chrome/Edge a HTTPS
  nebo localhost). Bez něj aplikace odmítne příjem a neukládá soubor v RAM.
- Soubor se čte po 16 KiB, odesílatel čeká na potvrzení zápisu a může mít
  maximálně 4 MiB nepotvrzených dat (plus omezená režie WebRTC).
- Potvrzení dokončení až po zavření souboru na disku. Je kontrolována
  přesná délka; samostatný SHA-256 souboru zatím chybí.
- Aplikace nemá vlastní TURN relay. Některé NATy/CGNAT a firewally
  proto přímé spojení nedovolí. Google STUN pomáhá s nalezením adresy,
  ale nepřenáší soubory.
- Při výpadku se nedokončený zápis zruší. Pokračování od posledního bloku
  není v této verzi implementováno. Nezavírej karty během přenosu.
- Dostupné místo na disku a dočasné soubory prohlížeče mohou ovlivnit uložení.
- Aplikace nemá nastavený velikostní limit 100 GB, ale skutečný přenos 100 GB
  musí být ověřen na cílových počítačích. Délka se zobrazuje v desetinných GB.
- Místnost neslouží jako ověření identity protistrany. Kód sdílej jen s důvěryhodnou osobou.

## Testy

    npm test

Testy ověřují životní cyklus místnosti, přístupové náhodné tokeny,
kontrolu vstupů a metadata souborů do 1 TB. Nejsou zátěžovým testem přenosu.
