import type { Metadata } from "next";
import Link from "next/link";
import "../artikkel.css";

export const metadata: Metadata = {
  title: "Nye amerikanske blodtrykksretningslinjer (AHA/ACC 2025) | Legeassistent",
  description:
    "Kort oppsummering av AHA/ACC 2025: når behandling bør starte, behandlingsmål, livsstilstiltak og valg av medikamenter."
};

export default function AhaBlodtrykk2025() {
  return (
    <main className="art">
      <nav className="art-back">
        <Link href="/?fane=nyheter">← Nyheter</Link>
      </nav>

      <article>
        <header className="art-head">
          <p className="art-kicker">Retningslinje · Hjerte og kar</p>
          <h1>Nye amerikanske blodtrykksretningslinjer: tidligere behandling og strengere mål</h1>
          <p className="art-meta">
            Legeassistent · <time dateTime="2026-12-02">2. desember 2026</time>
          </p>
          <p className="art-lead">
            American Heart Association og American College of Cardiology publiserte i august 2025 den første
            fullstendige oppdateringen av sin hypertensjonsretningslinje siden 2017. Grensene for hva som regnes som
            høyt blodtrykk er uendret, men retningslinjen anbefaler å starte medikamentell behandling tidligere, og
            den bruker en ny risikokalkulator (PREVENT).
          </p>
        </header>

        <section>
          <h2>Kategorier (uendret fra 2017)</h2>
          <div className="art-scale" role="img" aria-label="Blodtrykkskategorier: normal under 120/80, forhøyet 120 til 129 og under 80, stadium 1 130 til 139 eller 80 til 89, stadium 2 140/90 eller høyere">
            <div className="bp bp-0">
              <strong>Normalt</strong>
              <span>&lt;120 og &lt;80</span>
            </div>
            <div className="bp bp-1">
              <strong>Forhøyet</strong>
              <span>120–129 og &lt;80</span>
            </div>
            <div className="bp bp-2">
              <strong>Stadium 1</strong>
              <span>130–139 eller 80–89</span>
            </div>
            <div className="bp bp-3">
              <strong>Stadium 2</strong>
              <span>≥140 eller ≥90</span>
            </div>
          </div>
          <p className="art-small">
            Verdier i mm Hg, basert på gjennomsnitt av flere målinger. Blodtrykk over 180 og/eller 120 regnes som
            alvorlig hypertensjon og krever rask vurdering.
          </p>
        </section>

        <section>
          <h2>Når skal behandling starte?</h2>
          <div className="art-flow" aria-label="Flytskjema for behandlingsstart">
            <div className="flow-row">
              <div className="flow-who bp-1">Forhøyet<br />120–129/&lt;80</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-life">Livsstil</span>
                Livsstilstiltak og ny kontroll. Ingen medikamenter.
              </div>
            </div>

            <div className="flow-row">
              <div className="flow-who bp-2">Stadium 1<br />lav risiko</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-life">Livsstil</span>
                PREVENT under 7,5 % og ingen kjent hjerte og karsykdom, diabetes eller nyresykdom: livsstil i 3 til 6
                måneder. <strong>Nytt:</strong> start medikament dersom blodtrykket fortsatt er ≥130/80.
              </div>
            </div>

            <div className="flow-row">
              <div className="flow-who bp-2">Stadium 1<br />høy risiko</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-med">Medikament + livsstil</span>
                Klinisk hjerte og karsykdom, tidligere hjerneslag, diabetes, kronisk nyresykdom eller PREVENT ≥7,5 %:
                start medikament med en gang.
              </div>
            </div>

            <div className="flow-row">
              <div className="flow-who bp-3">Stadium 2<br />≥140/90</div>
              <div className="flow-arrow" aria-hidden="true">→</div>
              <div className="flow-what">
                <span className="tag tag-med2">To medikamenter + livsstil</span>
                Start med to medikamenter fra ulike klasser, helst som kombinasjonstablett.
              </div>
            </div>
          </div>

          <div className="art-goal">
            <div>
              <span className="goal-num">&lt;130/80</span>
              <span>Behandlingsmål for alle voksne</span>
            </div>
            <div>
              <span className="goal-num">&lt;120</span>
              <span>Systolisk mål det oppfordres til ved økt risiko</span>
            </div>
          </div>
        </section>

        <section>
          <h2>Hvilke tiltak?</h2>
          <div className="art-cols">
            <div className="art-card">
              <h3>Livsstil (alle)</h3>
              <ul>
                <li>Natrium under 2300 mg per døgn, ideelt 1500 mg (om lag 3,8 g salt)</li>
                <li>DASH eller tilsvarende hjertevennlig kosthold</li>
                <li>Helst ingen alkohol, ellers maks 2 enheter per dag for menn og 1 for kvinner</li>
                <li>Minst 5 % vektreduksjon ved overvekt</li>
                <li>75 til 150 minutter aerob trening og/eller styrketrening per uke</li>
                <li>Stressmestring, for eksempel pusteteknikker, meditasjon eller yoga</li>
              </ul>
            </div>
            <div className="art-card">
              <h3>Medikamenter</h3>
              <ul>
                <li>Førstevalg: ACE-hemmer, ARB, langtidsvirkende dihydropyridin kalsiumantagonist eller tiazid/tiazidlignende diuretikum</li>
                <li>Ved utilstrekkelig effekt: øk dosen eller legg til et middel fra en annen klasse</li>
                <li>Én gang daglig dosering og kombinasjonstabletter for bedre etterlevelse</li>
                <li>GLP-1-analog kan vurderes ved hypertensjon og overvekt eller fedme</li>
              </ul>
            </div>
            <div className="art-card">
              <h3>Utredning</h3>
              <ul>
                <li>Hjemmeblodtrykk for å bekrefte diagnosen og følge behandlingen</li>
                <li>Urin albumin/kreatinin ratio anbefales nå for alle med hypertensjon</li>
                <li>Aldosteron/renin ratio ved flere indikasjoner, blant annet søvnapné, og kan vurderes ved stadium 2</li>
                <li>PREVENT (10 års risiko, 30 til 79 år) erstatter Pooled Cohort Equations</li>
              </ul>
            </div>
          </div>
        </section>

        <section>
          <h2>Andre nyheter</h2>
          <ul>
            <li>
              <strong>Hjernehelse:</strong> systolisk blodtrykk under 130 anbefales med høyeste evidensgrad for å
              redusere risiko for kognitiv svikt og demens.
            </li>
            <li>
              <strong>Graviditet:</strong> kronisk hypertensjon i svangerskapet behandles ved ≥140/90. Lavdose
              acetylsalisylsyre for å redusere risiko for preeklampsi bør tas opp. Etter svangerskapsrelatert
              hypertensjon bør blodtrykket kontrolleres minst årlig.
            </li>
            <li>
              <strong>Resistent hypertensjon:</strong> nyrenervedenervering omtales som et mulig tiltak hos utvalgte
              pasienter.
            </li>
          </ul>
        </section>

        <aside className="art-note">
          <h2>Hva betyr dette i Norge?</h2>
          <p>
            Dette er en amerikansk retningslinje. I norsk allmennpraksis gjelder fortsatt Helsedirektoratets
            retningslinje for forebygging av hjerte og karsykdom, med NORRISK 2 som risikoverktøy. PREVENT er ikke
            validert for norsk befolkning. Retningen er likevel den samme som i europeiske anbefalinger (ESC 2024): tidligere
            behandling, systolisk mål i området 120 til 129 når det tåles, og bred bruk av kombinasjonstabletter.
          </p>
          <p>
            <Link href="/artikler/blodtrykk-usa-norge">Se sammenligning av amerikanske og norske anbefalinger →</Link>
          </p>
        </aside>

        <footer className="art-sources">
          <h2>Kilder</h2>
          <ul>
            <li>
              <a href="https://pubmed.ncbi.nlm.nih.gov/40815242/" target="_blank" rel="noopener noreferrer">
                Jones DW et al. 2025 AHA/ACC Guideline for the Prevention, Detection, Evaluation, and Management of
                High Blood Pressure in Adults. J Am Coll Cardiol 2025;86(18):1567–1678
              </a>
            </li>
            <li>
              <a href="https://www.acc.org/About-ACC/Press-Releases/2025/08/13/20/03/New-high-blood-pressure-guideline-emphasizes-prevention-early-treatment-to-reduce-cvd-risk" target="_blank" rel="noopener noreferrer">
                ACC: New High Blood Pressure Guideline Emphasizes Prevention, Early Treatment
              </a>
            </li>
            <li>
              <a href="https://professional.heart.org/en/science-news/2025-high-blood-pressure-guideline/top-things-to-know" target="_blank" rel="noopener noreferrer">
                AHA: Top Things to Know, 2025 High Blood Pressure Guideline
              </a>
            </li>
            <li>
              <a href="https://www.acc.org/Latest-in-Cardiology/Articles/2025/10/01/01/New-in-Clinical-Guidance-HBP" target="_blank" rel="noopener noreferrer">
                ACC: New in Clinical Guidance, High Blood Pressure
              </a>
            </li>
          </ul>
          <p className="art-small">
            Oppsummeringen er forenklet. Se fullteksten for evidensgrader og unntak.
          </p>
        </footer>
      </article>
    </main>
  );
}
