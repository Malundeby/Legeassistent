import type { Metadata } from "next";
import Link from "next/link";
import "../artikkel.css";

export const metadata: Metadata = {
  title: "Blodtrykk: amerikanske og norske anbefalinger side om side | Legeassistent",
  description:
    "Sammenligning av AHA/ACC 2025 og Helsedirektoratets retningslinje: når medikament bør starte, behandlingsmål, risikoverktøy og oppstart med kombinasjon."
};

export default function BlodtrykkUsaNorge() {
  return (
    <main className="art">
      <nav className="art-back">
        <Link href="/?fane=nyheter">← Nyheter</Link>
      </nav>

      <article>
        <header className="art-head">
          <p className="art-kicker">Retningslinje · Hjerte og kar</p>
          <h1>Blodtrykk i USA og Norge: samme diagnose, ulike grenser for behandling</h1>
          <p className="art-meta">
            Legeassistent · <time dateTime="2026-12-03">3. desember 2026</time>
          </p>
          <p className="art-lead">
            Den nye amerikanske retningslinjen (AHA/ACC 2025) starter medikamentell behandling tidligere og sikter
            lavere enn Helsedirektoratets retningslinje for forebygging av hjerte og karsykdom. Her er de viktigste
            forskjellene, med to eksempelpasienter. I norsk allmennpraksis er det fortsatt den norske retningslinjen
            som gjelder.
          </p>
          <p className="art-small">
            Les også: <Link href="/artikler/aha-blodtrykk-2025">oppsummering av AHA/ACC 2025</Link>.
          </p>
        </header>

        <section>
          <h2>Behandlingsmål</h2>
          <div className="art-goal art-goal-3">
            <div>
              <span className="goal-num">&lt;130/80</span>
              <span>USA (AHA/ACC 2025): alle voksne, og under 120 systolisk oppfordres ved økt risiko</span>
            </div>
            <div>
              <span className="goal-num">120–129</span>
              <span>Europa (ESC 2024): systolisk målområde for de fleste på behandling, når det tåles</span>
            </div>
            <div>
              <span className="goal-num">&lt;140/90</span>
              <span>Norge (Helsedirektoratet): under 80 år. Under 150 systolisk over 80 år</span>
            </div>
          </div>
          <p className="art-small">Kontorblodtrykk i mm Hg.</p>
        </section>

        <section>
          <h2>Side om side</h2>
          <div className="art-table-wrap">
            <table className="art-table">
              <thead>
                <tr>
                  <th scope="col"></th>
                  <th scope="col">USA (AHA/ACC 2025)</th>
                  <th scope="col">Norge (Helsedirektoratet)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Risikoverktøy</th>
                  <td data-label="USA">PREVENT, 10 års risiko, 30 til 79 år. Grense 7,5 %.</td>
                  <td data-label="Norge">NORRISK 2, 10 års risiko for hjerteinfarkt og hjerneslag. Supplert med tilleggsfaktorer.</td>
                </tr>
                <tr>
                  <th scope="row">130–139/80–89</th>
                  <td data-label="USA">
                    Medikament straks ved høy risiko. Ved lav risiko livsstil i 3 til 6 måneder, deretter medikament
                    om fortsatt ≥130/80.
                  </td>
                  <td data-label="Norge">
                    Høyt normalt blodtrykk. Medikament anbefales ikke uten videre, fordi det mangler
                    intervensjonsstudier. Ved organskade behandles organskaden.
                  </td>
                </tr>
                <tr>
                  <th scope="row">140–159/90–99</th>
                  <td data-label="USA">Stadium 2: medikament for alle, helst to midler fra start.</td>
                  <td data-label="Norge">
                    Medikament ved organskade eller diabetes. Ellers livsstil først, og samlet risiko (NORRISK 2)
                    veier inn.
                  </td>
                </tr>
                <tr>
                  <th scope="row">≥160/100</th>
                  <td data-label="USA">Medikament, to midler fra start.</td>
                  <td data-label="Norge">Medikament for alle, uavhengig av risikoberegning.</td>
                </tr>
                <tr>
                  <th scope="row">Kjent hjerte og karsykdom</th>
                  <td data-label="USA">Medikament ved ≥130/80. Mål under 130/80.</td>
                  <td data-label="Norge">Medikament ved ≥140/90. Generelt mål under 140/90, lavere kan vurderes for eksempel etter hjerneslag.</td>
                </tr>
                <tr>
                  <th scope="row">Diabetes</th>
                  <td data-label="USA">Medikament ved ≥130/80. Mål under 130/80.</td>
                  <td data-label="Norge">
                    Medikament ved over 140/90. Mål under 135/85, og 130/80 bør vurderes hos yngre, ved
                    mikrovaskulære komplikasjoner og økt slagrisiko.
                  </td>
                </tr>
                <tr>
                  <th scope="row">Eldre</th>
                  <td data-label="USA">Samme mål, med individuell vurdering ved skrøpelighet og kort forventet levetid.</td>
                  <td data-label="Norge">Over 80 år: mål under 150 systolisk (målområde 140 til 150). Se etter ortostatisk hypotensjon.</td>
                </tr>
                <tr>
                  <th scope="row">Oppstart med kombinasjon</th>
                  <td data-label="USA">To medikamenter, helst kombinasjonstablett, ved stadium 2.</td>
                  <td data-label="Norge">To lavdosemidler ved ≥160/100 og høy risiko. Monoterapi kan være start ved lav eller moderat risiko.</td>
                </tr>
                <tr>
                  <th scope="row">Førstevalg</th>
                  <td data-label="USA">ACE hemmer, ARB, dihydropyridin kalsiumantagonist eller tiazid.</td>
                  <td data-label="Norge">Samme klasser, med anbefalte kombinasjoner. Unngå ACE hemmer sammen med ARB.</td>
                </tr>
                <tr>
                  <th scope="row">Utredning</th>
                  <td data-label="USA">Hjemmeblodtrykk. Urin albumin/kreatinin ratio for alle. Aldosteron/renin ratio ved flere indikasjoner.</td>
                  <td data-label="Norge">Gjentatte målinger, hjemmeblodtrykk eller 24 timers måling. Kartlegg organskade og andre risikofaktorer.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2>To eksempelpasienter</h2>

          <div className="art-case">
            <h3>Mann 55 år, 148/92 ved gjentatte målinger, ingen diabetes, ingen organskade, lav risiko</h3>
            <div className="flow-row">
              <div className="flow-who bp-3">USA</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-med2">To medikamenter + livsstil</span>
                Stadium 2. Start med kombinasjonstablett, mål under 130/80.
              </div>
            </div>
            <div className="flow-row">
              <div className="flow-who bp-1">Norge</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-life">Livsstil</span>
                Under 160/100 uten organskade eller diabetes. Livsstil og ny kontroll. NORRISK 2 avgjør om statin og
                blodtrykksmedisin bør vurderes.
              </div>
            </div>
          </div>

          <div className="art-case">
            <h3>Kvinne 62 år med type 2 diabetes, 134/82</h3>
            <div className="flow-row">
              <div className="flow-who bp-2">USA</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-med">Medikament + livsstil</span>
                Stadium 1 med diabetes regnes som høy risiko. Start medikament, mål under 130/80.
              </div>
            </div>
            <div className="flow-row">
              <div className="flow-who bp-1">Norge</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-life">Livsstil</span>
                Under grensen på 140/90 og innenfor målet på 135/85. Medikament er ikke anbefalt ut fra blodtrykket
                alene, men lavere mål kan vurderes ved nyrepåvirkning eller økt slagrisiko.
              </div>
            </div>
          </div>
        </section>

        <section>
          <h2>Der de er enige</h2>
          <ul>
            <li>Diagnosen bekreftes med gjentatte målinger, gjerne hjemmeblodtrykk.</li>
            <li>Livsstilstiltak er en del av behandlingen for alle, også når det brukes medikamenter.</li>
            <li>De samme fire legemiddelklassene er førstevalg, og kombinasjon av to klasser er ofte nødvendig.</li>
            <li>Blodtrykk ≥160/100 skal behandles med medikament uansett beregnet risiko.</li>
          </ul>
        </section>

        <aside className="art-note">
          <h2>Hva betyr dette i praksis?</h2>
          <p>
            Forskjellen er i hovedsak ett trinn: den amerikanske retningslinjen starter behandling omtrent 10 mm Hg
            tidligere og sikter omtrent 10 mm Hg lavere enn den norske. De norske grensene bygger i hovedsak på
            2017-utgaven av retningslinjen, mens både AHA/ACC 2025 og ESC 2024 bygger på nyere studier av intensiv
            blodtrykkssenking. PREVENT er ikke validert i norsk befolkning, så NORRISK 2 er fortsatt riktig
            risikoverktøy her. For pasienter med høy risiko som tåler behandlingen godt, kan det likevel være
            faglig rimelig å sikte lavere enn 140/90, i tråd med europeiske anbefalinger.
          </p>
        </aside>

        <footer className="art-sources">
          <h2>Kilder</h2>
          <ul>
            <li>
              <a href="https://www.helsedirektoratet.no/retningslinjer/forebygging-av-hjerte-og-karsykdom/legemidler-ved-primaerforebygging-av-hjerte-og-karsykdom/legemiddelbehandling-av-hoyt-blodtrykk" target="_blank" rel="noopener noreferrer">
                Helsedirektoratet: Legemiddelbehandling av høyt blodtrykk
              </a>
            </li>
            <li>
              <a href="https://www.helsedirektoratet.no/retningslinjer/forebygging-av-hjerte-og-karsykdom/risikovurdering-og-grense-for-legemiddelbehandling-ved-forebygging-av-hjerte-og-karsykdom/risikovurdering-og-grense-for-legemiddelbehandling-ved-forebygging-av-hjerte-og-karsykdom" target="_blank" rel="noopener noreferrer">
                Helsedirektoratet: Risikovurdering og grense for legemiddelbehandling (NORRISK 2)
              </a>
            </li>
            <li>
              <a href="https://www.helsedirektoratet.no/retningslinjer/forebygging-av-hjerte-og-karsykdom/legemidler-ved-sekundaerforebygging-etter-pavist-hjertesykdom-aterosklerose-og-iskemisk-hjerneslag/blodtrykksbehandling-ved-kjent-hjerte-og-karsykdom" target="_blank" rel="noopener noreferrer">
                Helsedirektoratet: Blodtrykksbehandling ved kjent hjerte og karsykdom
              </a>
            </li>
            <li>
              <a href="https://www.helsedirektoratet.no/retningslinjer/diabetes/legemidler-til-forebygging-av-makrovaskulaere-senkomplikasjoner-ved-diabetes/blodtrykk-intervensjonsgrense-behandlingsmal-og-valg-av-legemidler-ved-diabetes" target="_blank" rel="noopener noreferrer">
                Helsedirektoratet: Blodtrykk ved diabetes
              </a>
            </li>
            <li>
              <a href="https://www.helsedirektoratet.no/retningslinjer/forebygging-av-hjerte-og-karsykdom/legemiddelbehandling-hos-eldre-ved-forebygging-av-hjerte-og-karsykdom/blodtrykksbehandling-med-legemidler-hos-eldre-75-ar" target="_blank" rel="noopener noreferrer">
                Helsedirektoratet: Blodtrykksbehandling hos eldre over 75 år
              </a>
            </li>
            <li>
              <a href="https://pubmed.ncbi.nlm.nih.gov/40815242/" target="_blank" rel="noopener noreferrer">
                Jones DW et al. 2025 AHA/ACC Guideline for the Prevention, Detection, Evaluation, and Management of
                High Blood Pressure in Adults. J Am Coll Cardiol 2025;86(18):1567–1678
              </a>
            </li>
            <li>
              <a href="https://doi.org/10.1093/eurheartj/ehae178" target="_blank" rel="noopener noreferrer">
                McEvoy JW et al. 2024 ESC Guidelines for the management of elevated blood pressure and hypertension.
                Eur Heart J 2024
              </a>
            </li>
          </ul>
          <p className="art-small">
            Sammenligningen er forenklet. Se retningslinjene for evidensgrader, unntak og særlige pasientgrupper.
          </p>
        </footer>
      </article>
    </main>
  );
}
