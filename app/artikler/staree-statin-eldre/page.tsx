import type { Metadata } from "next";
import Link from "next/link";
import "../artikkel.css";

export const metadata: Metadata = {
  title: "STAREE: statin som primærforebygging hos eldre over 70 år | Legeassistent",
  description:
    "Atorvastatin ga 30 % færre alvorlige hjerte og karhendelser hos friske eldre over 70 år, men ikke flere år uten demens eller funksjonssvikt. Med sammenligning mot Helsedirektoratets retningslinje."
};

export default function StareeStatinEldre() {
  return (
    <main className="art">
      <nav className="art-back">
        <Link href="/?fane=nyheter">← Nyheter</Link>
      </nav>

      <article>
        <header className="art-head">
          <p className="art-kicker">Klinisk forskning · Hjerte og kar</p>
          <h1>Statin etter 70: færre hjerteinfarkt og slag, men ikke flere friske år</h1>
          <p className="art-meta">
            Legeassistent · <time dateTime="2026-12-03">3. desember 2026</time>
          </p>
          <p className="art-lead">
            Den australske STAREE-studien er det første store randomiserte forsøket som er laget for å teste statin
            som primærforebygging hos eldre. Atorvastatin 40 mg ga 30 % færre alvorlige hjerte og karhendelser hos
            hjemmeboende personer over 70 år, men forlenget ikke tiden uten demens eller funksjonssvikt. Studien
            styrker kunnskapsgrunnlaget for norske råd, men endrer ikke kravet om individuell vurdering.
          </p>
        </header>

        <section>
          <h2>Hovedfunn</h2>
          <div className="art-goal art-goal-3">
            <div>
              <span className="goal-num">−30 %</span>
              <span>Alvorlige hjerte og karhendelser: 6,0 % mot 8,3 % (HR 0,70; 95 % KI 0,61–0,82)</span>
            </div>
            <div>
              <span className="goal-num">NNT ≈ 44</span>
              <span>Over knapt 6 år, for å forhindre én hendelse (absolutt risikoreduksjon 2,3 prosentpoeng)</span>
            </div>
            <div>
              <span className="goal-num">HR 0,94</span>
              <span>Død, demens eller varig funksjonssvikt: 12,8 % mot 13,6 % (95 % KI 0,84–1,05). Ikke signifikant</span>
            </div>
          </div>
          <p className="art-small">NNT er beregnet av Legeassistent ut fra publiserte hendelsesrater.</p>
        </section>

        <section>
          <h2>Om studien</h2>
          <ul>
            <li>Dobbeltblindet, placebokontrollert studie rekruttert fra allmennpraksis i Australia.</li>
            <li>
              9971 hjemmeboende personer fra 70 år uten kjent hjerte og karsykdom, diabetes eller demens.
              Gjennomsnittsalder 74,7 år, 52 % kvinner, om lag 40 % var 75 år eller eldre.
            </li>
            <li>
              Atorvastatin 40 mg (startdose 20 mg, økt etter en måned ved god toleranse) eller placebo. Median
              oppfølging 5,9 år.
            </li>
            <li>
              Hendelsesendepunktet var kardiovaskulær død, ikke-dødelig hjerteinfarkt, hjerneslag eller koronar
              revaskularisering. Gevinsten skyldtes særlig færre ikke-dødelige infarkt og revaskulariseringer, og var
              lik under og over 75 år.
            </li>
            <li>LDL-kolesterol falt om lag 1,2 mmol/L med atorvastatin mot 0,4 mmol/L med placebo.</li>
          </ul>
        </section>

        <section>
          <h2>Bivirkninger</h2>
          <div className="art-table-wrap">
            <table className="art-table">
              <thead>
                <tr>
                  <th scope="col"></th>
                  <th scope="col">Atorvastatin</th>
                  <th scope="col">Placebo</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Alvorlige uønskede hendelser</th>
                  <td data-label="Atorvastatin">2,7 %</td>
                  <td data-label="Placebo">2,7 %</td>
                </tr>
                <tr>
                  <th scope="row">Muskel og skjelettplager</th>
                  <td data-label="Atorvastatin">32,0 %</td>
                  <td data-label="Placebo">29,4 %</td>
                </tr>
                <tr>
                  <th scope="row">Lever og galleveier</th>
                  <td data-label="Atorvastatin">3,3 %</td>
                  <td data-label="Placebo">0,9 %</td>
                </tr>
                <tr>
                  <th scope="row">Nye diabetesrelaterte hendelser</th>
                  <td data-label="Atorvastatin">4,0 %</td>
                  <td data-label="Placebo">2,7 %</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="art-small">
            Om lag halvparten hadde muskel og skjelettplager allerede ved studiestart. 7,2 % avsluttet studiemedisinen
            på grunn av en uønsket hendelse.
          </p>
        </section>

        <section>
          <h2>STAREE og norske anbefalinger side om side</h2>
          <div className="art-table-wrap">
            <table className="art-table">
              <thead>
                <tr>
                  <th scope="col"></th>
                  <th scope="col">STAREE</th>
                  <th scope="col">Norge (Helsedirektoratet)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Alder</th>
                  <td data-label="STAREE">Alle fra 70 år, uavhengig av beregnet risiko.</td>
                  <td data-label="Norge">
                    Under 75 år: samlet risiko (NORRISK 2) og lipidnivå avgjør, for eksempel LDL over 5,0 mmol/L. Egen
                    anbefaling for primærforebygging over 75 år.
                  </td>
                </tr>
                <tr>
                  <th scope="row">Over 75 år</th>
                  <td data-label="STAREE">Samme effekt på hendelser som hos 70 til 74-åringer.</td>
                  <td data-label="Norge">
                    Statin bare etter individuell vurdering av nytte og risiko, med vekt på annen sykdom og
                    polyfarmasi. Svak anbefaling.
                  </td>
                </tr>
                <tr>
                  <th scope="row">Dose</th>
                  <td data-label="STAREE">Atorvastatin 40 mg.</td>
                  <td data-label="Norge">Atorvastatin 10–20 mg, uten definert behandlingsmål.</td>
                </tr>
                <tr>
                  <th scope="row">Kunnskapsgrunnlag</th>
                  <td data-label="STAREE">Stor, blindet, placebokontrollert studie.</td>
                  <td data-label="Norge">Vurdert som lav kvalitet, få studier i aldersgruppen.</td>
                </tr>
                <tr>
                  <th scope="row">Diabetes</th>
                  <td data-label="STAREE">Ekskludert.</td>
                  <td data-label="Norge">Regnes som høy risiko. Statin anbefales også over 75 år.</td>
                </tr>
                <tr>
                  <th scope="row">Seponering</th>
                  <td data-label="STAREE">Ikke undersøkt.</td>
                  <td data-label="Norge">Ved kreft, underernæring, alvorlig organsvikt eller alvorlig demens.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2>To eksempelpasienter</h2>

          <div className="art-case">
            <h3>Kvinne 77 år, selvhjulpen, røyker, behandlet hypertensjon, LDL 4,2 mmol/L, få andre legemidler</h3>
            <div className="flow-row">
              <div className="flow-who bp-2">Vurdering</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-med">Tilby statin</span>
                Høy risiko, god funksjon og forventet levetid over fem år. Ligner deltakerne i STAREE. Drøft gevinst
                og bivirkninger, start med atorvastatin 10–20 mg etter norsk anbefaling.
              </div>
            </div>
          </div>

          <div className="art-case">
            <h3>Mann 86 år, hjemmesykepleie, begynnende kognitiv svikt, ti faste legemidler</h3>
            <div className="flow-row">
              <div className="flow-who bp-1">Vurdering</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-life">Ikke statin</span>
                Skrøpelig, høy legemiddelbyrde og usikker forventet levetid. Ville ikke vært med i STAREE, og
                studien viste ingen gevinst for demens eller funksjon.
              </div>
            </div>
          </div>
          <p className="art-small">Eksemplene er illustrasjoner og erstatter ikke klinisk vurdering.</p>
        </section>

        <aside className="art-note">
          <h2>Hva betyr dette i praksis?</h2>
          <p>
            STAREE fyller det største hullet i de norske rådene, som beskriver kunnskapsgrunnlaget for
            primærforebygging hos eldre som svakt. Samtidig støtter studien den norske forsiktigheten: medisinen ga
            ikke flere år uten demens eller funksjonssvikt, og enkelte bivirkninger var vanligere. Alder alene er
            ikke lenger et godt argument mot statin hos spreke eldre med høy risiko, men statin bør heller ikke gis
            automatisk til alle over 70. Merk at studien brukte 40 mg, dobbelt så mye som den høyeste dosen
            Helsedirektoratet anbefaler for eldre. Pasienten bør få vite at gevinsten er færre hjertehendelser, ikke
            lengre funksjonsfri levetid. Den pågående PREVENTABLE-studien (planlagt 20 000 deltakere) ventes å gi
            bedre svar på demens og funksjon.
          </p>
        </aside>

        <footer className="art-sources">
          <h2>Kilder</h2>
          <ul>
            <li>
              <a href="https://www.escardio.org/news/press/press-releases/cholesterol-lowering-medication-reduces-major-cardiovascular-events-by-30-per-cent-in-older-people-without-known-cardiovascular-disease/" target="_blank" rel="noopener noreferrer">
                ESC: Cholesterol-lowering medication reduces major cardiovascular events by 30 % in older people
                without known cardiovascular disease (ESC Congress 2026)
              </a>
            </li>
            <li>
              <a href="https://www.tctmd.com/news/staree-statins-cut-mace-risk-30-older-adults-no-cvd-history" target="_blank" rel="noopener noreferrer">
                TCTMD: STAREE: Statins Cut MACE Risk by 30 % in Older Adults With No CVD History
              </a>
            </li>
            <li>
              <a href="https://www.helsedirektoratet.no/retningslinjer/forebygging-av-hjerte-og-karsykdom/legemiddelbehandling-hos-eldre-ved-forebygging-av-hjerte-og-karsykdom/statinbehandling-hos-eldre-75-ar" target="_blank" rel="noopener noreferrer">
                Helsedirektoratet: Statinbehandling hos eldre over 75 år
              </a>
            </li>
            <li>
              <a href="https://www.helsedirektoratet.no/retningslinjer/forebygging-av-hjerte-og-karsykdom/legemidler-ved-primaerforebygging-av-hjerte-og-karsykdom/bruk-av-statiner-og-andre-lipidsenkende-legemidler-ved-primaerforebygging-av-hjerte-og-karsykdom" target="_blank" rel="noopener noreferrer">
                Helsedirektoratet: Bruk av statiner og andre lipidsenkende legemidler ved primærforebygging
              </a>
            </li>
            <li>
              <a href="https://legeforeningen.no/en/Choosing-Wisely/Recommendations/den-norske-legeforening/norsk-forening-for-geriatri/unnga-bruk-av-statiner-som-primarprofylakse-hos-eldre-uten-at-det-er-gjort-en-individuell-vurdering-av-nytte-og-risiko/" target="_blank" rel="noopener noreferrer">
                Gjør kloke valg (Norsk forening for geriatri): Unngå statiner som primærprofylakse hos eldre uten
                individuell vurdering
              </a>
            </li>
          </ul>
          <p className="art-small">
            Oppsummeringen er forenklet. Se studien og retningslinjene for detaljer, evidensgrader og unntak.
          </p>
        </footer>
      </article>
    </main>
  );
}
