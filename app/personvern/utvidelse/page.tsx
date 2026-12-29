import Link from "next/link";
import { SiteTop } from "@/app/components/SiteHeader";

export const metadata = {
  title: "Personvern for nettleserutvidelsen · Legeassistent",
  description: "Hva utvidelsen Legeassistent fraser leser, lagrer og sender.",
};

/** Privacy policy linked from the Chrome Web Store. Keep in step with extension/ and /api/fraser/pakke. */
export default function PersonvernUtvidelse() {
  return (
    <>
      <SiteTop />
      <main style={{ maxWidth: 760, padding: "24px 24px 56px", lineHeight: 1.6 }}>
        <h1>Personvern for Legeassistent fraser</h1>
        <p>Gjelder nettleserutvidelsen «Legeassistent fraser». Sist oppdatert 29. desember 2026.</p>
        <p>
          <strong>Kort sagt:</strong> Utvidelsen setter inn ferdige fraser i tekstfelt. Det du skriver på nettsider, også i
          journalsystemer, blir verken lagret eller sendt noe sted. Den har ingen reklame, sporing eller analyse.
        </p>

        <h2>Hva utvidelsen leser på nettsider</h2>
        <ul>
          <li>Når du trykker mellomrom eller Tab i et tekstfelt, leser den inntil 60 tegn foran markøren for å se om de slutter på en hurtigkode, for eksempel .rygg.</li>
          <li>Den følger med på tastetrykk for å kjenne igjen hurtigkoder og snarveien til hurtigsøket.</li>
          <li>Den husker hvilket felt du sist skrev i, så lenge siden er åpen, for å kunne sette inn en frase der.</li>
          <li>Når den setter inn en frase, kan den lese feltets innhold et øyeblikk for å plassere teksten riktig.</li>
        </ul>
        <p>
          Er siden et journalsystem, kan teksten foran markøren inneholde helseopplysninger. Alt dette skjer bare i nettleserens
          minne på din maskin. Det lagres ikke, og sendes ikke til legeassistent.no eller andre. Passordfelt leses aldri.
        </p>

        <h2>Hva som lagres på maskinen din</h2>
        <ul>
          <li>Fellesfrasene og, hvis du er logget inn, dine egne fraser. Har du lagt inn navn eller signatur i profilen, kan det stå i frasene.</li>
          <li>Innstillingene dine, og navnet på nettsteder der du har slått utvidelsen av.</li>
          <li>Tidspunkt for siste henting og eventuell feilmelding.</li>
        </ul>
        <p>Alt dette slettes når du fjerner utvidelsen.</p>

        <h2>Hva som sendes over nettet</h2>
        <p>
          Utvidelsen henter fraser fra legeassistent.no, vanligvis hvert 30. minutt. Er du logget inn der, følger
          innloggingskapselen med, slik at du får dine egne fraser. Søk, valgte fraser og nettsidene du besøker, sendes ikke.
          Som ved alle nettbesøk ser serveren IP-adressen din når frasene hentes.
        </p>

        <h2>Konto på legeassistent.no</h2>
        <p>
          Konto er valgfritt. Med konto lagres e-postadressen, profilen og dine egne fraser hos databaseleverandøren Supabase
          (Irland), og nettstedet leveres av Vercel. De behandler opplysningene på vegne av Legeassistent. Opplysningene lagres
          til du sletter dem eller ber om at kontoen slettes. Egne fraser kan du endre og slette selv under{" "}
          <Link href="/fraser">Fraser</Link>. Ikke lagre pasientopplysninger i fraser.
        </p>

        <h2>Deling og begrenset bruk</h2>
        <p>
          Opplysninger selges ikke, brukes ikke til reklame eller kredittvurdering, og deles ikke med andre enn
          leverandørene over. Ingen leser dine egne fraser, med mindre du ber om hjelp, eller det er nødvendig av hensyn til
          sikkerhet eller lov.
        </p>
        <p>
          Bruken av opplysninger fra utvidelsen følger Chrome Web Stores retningslinjer for brukerdata, også kravene til
          begrenset bruk (Limited Use).
        </p>

        <h2>Rettigheter og kontakt</h2>
        <p>
          Du kan be om innsyn, retting og sletting med tilbakemeldingsknappen på <Link href="/">forsiden</Link>. Du kan også
          klage til Datatilsynet.
        </p>

        <h2 lang="en">Summary in English</h2>
        <p lang="en">
          The extension inserts the user&apos;s saved phrases into text fields. To detect a shortcut it reads up to 60 characters
          before the cursor, in memory on the device only. Page content, keystrokes, searches and browsing activity are never
          stored or transmitted. Password fields are never read. Phrases are downloaded from legeassistent.no, using the
          site&apos;s own login cookie when the user is signed in, and cached locally. No ads, analytics or sale of data. The use of
          information complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.
        </p>
      </main>
    </>
  );
}
