import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from "@/components/landing/legal-page";
import { pageMetadata } from '@/lib/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: "Datenschutz",
  description: "Datenschutzerklärung von Paulik & Reisch nach DSGVO, BDSG und TDDDG.",
  path: '/datenschutz',
});

export default function DatenschutzPage() {
  const gamesPublic = process.env.GAMES_ACCOUNT_RELEASE === '1';
  return (
    <LegalPage title={"Datenschutz\u00ADerklärung"} description="Wie wir personenbezogene Daten verarbeiten und Deine Privatsphäre schützen.">
            <p className="text-sm text-muted-foreground">Stand: {new Date().toLocaleDateString("de-DE", { year: "numeric", month: "long", day: "numeric" })}</p>

            <h2>1. Verantwortlicher</h2>
            <p>
              Verantwortlicher im Sinne von Art. 4 Nr. 7 DSGVO ist:<br />
              Philipp Paulik<br />
              Mozartstraße 1<br />
              53819 Neunkirchen-Seelscheid<br />
              E-Mail: philipp.l.paulik@gmail.com<br />
              Bei Fragen zum Datenschutz erreichst Du uns unter der genannten E-Mail-Adresse.
            </p>

            <h2>2. Erhebung und Verarbeitung personenbezogener Daten</h2>
            <h3>2.1 Server-Logfiles</h3>
            <p>
              Beim Aufruf unserer Seiten erheben wir automatisch Informationen, die Dein Browser übermittelt
              (IP-Adresse, Datum und Uhrzeit, abgerufene Seite, Referrer-URL, Browsertyp). Die Verarbeitung
              erfolgt auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem
              störungsfreien Betrieb). Eine Zusammenführung mit anderen Datenquellen findet nicht statt.
            </p>

            <h3>2.2 Newsletter</h3>
            <p>
              Wenn Du unseren Newsletter abonnierst, verarbeiten wir Deine E-Mail-Adresse sowie die freiwillig
              angegebenen Daten auf Grundlage Deiner Einwilligung gemäß Art. 6 Abs. 1 lit. a DSGVO. Eine
              Übertragung an Dritte erfolgt nicht. Du kannst den Newsletter jederzeit über den Abmeldelink
              in jeder E-Mail widerrufen.
            </p>

            <h3>2.3 Firebase / Firestore</h3>
            <p>
              Wir verwenden unsere bestehende Firebase-/Firestore-Datenbank für freiwillig übermittelte
              Worthaft-Rückmeldungen und Wortvorschläge. Ohne Games-Konto liegen Spielstände lokal in Deinem
              Browser. Für die Reichweitenmessung speichern wir nur nach Deiner Zustimmung eine zufällige,
              pseudonyme Browser-ID für höchstens 90 Tage lokal. Mit Nutzungsereignissen übermitteln wir
              diese Kennung, aufgerufene Seiten, Zeitpunkt sowie Browser-, Sprach- und Bildschirmangaben
              an unsere Firebase-/Firestore-Datenbank. Es wird dafür kein Anmeldekonto erstellt und
              die Analytics-ID wird nicht mit einer Firebase-Anmelde-UID verknüpft.
              Rechtsgrundlagen für diese Analytics-Speicherung und Verarbeitung sind Deine Einwilligung
              nach § 25 Abs. 1 TDDDG und Art. 6 Abs. 1 lit. a DSGVO. Du kannst sie jederzeit über
              „Cookie-Einstellungen“ widerrufen. Dabei wird die lokale ID entfernt und die weitere Erfassung
              beendet. Bereits übermittelte Ereignisse werden nicht allein durch das Entfernen der lokalen
              ID gelöscht. Einzelheiten zur lokalen Speicherung stehen in der Cookie-Richtlinie.
            </p>

            <h3>2.3a Google Analytics 4</h3>
            <p>
              Nur wenn Du in der Kategorie „Analyse &amp; Leistung“ zustimmst, binden wir Google Analytics 4
              ein, einen Dienst der Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland.
              Google setzt dafür Cookies (&bdquo;_ga&ldquo;, &bdquo;_ga_6WNHMF6WPD&ldquo;) und verarbeitet aufgerufene
              Seiten, Zeitpunkt, Geräte- und Browserangaben, ungefähren Standort und die IP-Adresse, um uns
              Reichweitenstatistiken zu liefern. Dabei kann eine Übermittlung an Google in die USA stattfinden;
              Google ist nach dem EU-US Data Privacy Framework zertifiziert. Werbefunktionen und
              Google-Signale sind ausgeschaltet. Rechtsgrundlagen sind Deine Einwilligung nach § 25 Abs. 1
              TDDDG und Art. 6 Abs. 1 lit. a DSGVO. Du kannst sie jederzeit über „Cookie-Einstellungen“ im
              Footer widerrufen; dann wird Google Analytics nicht mehr geladen und die „_ga“-Cookies werden in
              diesem Browser gelöscht. Bereits an Google übermittelte Daten löschen wir nach der in Google
              Analytics eingestellten Aufbewahrungsdauer.
            </p>

            <h3>2.4 Lokale Speicherung (Worthaft)</h3>
            <p>
              Ohne Konto bleiben Deine Games-Spielstände im lokalen Speicher Deines Browsers (localStorage).
              Eine serverseitige Auswertung dieser Daten findet nicht statt.
            </p>

            <h3>2.5 Experimentelle Schreibstube (/gpt)</h3>
            <p>
              Wenn Du die experimentelle Schreibstube nutzt, werden die von Dir eingegebenen Nachrichten
              und für den Gesprächszusammenhang erforderliche vorherige Nachrichten an unseren Server und von
              dort an OpenRouter übermittelt, damit eine Antwort erstellt werden kann. Über den für Worthaft
              eingerichteten OpenRouter-Zugang wird ein bei OpenRouter verfügbares Sprachmodell angefragt.
              Bitte gib keine besonderen Kategorien personenbezogener Daten, Geheimnisse oder andere
              vertrauliche Inhalte ein. Die Verarbeitung erfolgt zur Bereitstellung der von Dir angeforderten
              Funktion auf Grundlage von Art. 6 Abs. 1 lit. b DSGVO, soweit die Anfrage hierauf gerichtet ist,
              andernfalls auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem
              freiwillig genutzten experimentellen Schreibangebot). Einzelheiten zu Verarbeitung und
              möglichen Speicherfristen beim jeweiligen Modellanbieter richten sich zusätzlich nach den
              Datenschutzinformationen und Nutzungsbedingungen von OpenRouter und dem verwendeten Anbieter.
            </p>
            <p>
              Der Chatverlauf wird nur lokal in Deinem Browser gespeichert, nicht in einem Nutzerkonto oder
              einer Datenbank. Du kannst einzelne Chats in der Seitenleiste löschen oder den Verlauf über
              die Website-Daten Deines Browsers entfernen. Deine Eingaben und KI-Antworten werden nicht in
              unserer Firestore-Datenbank gespeichert.
            </p>

            {gamesPublic && <>
              <h3 id="games">2.6 Optionales Games-Konto</h3>
              <p>Worthaft, Wikiland, Sudoku und Bits sind ohne Konto spielbar. Wenn Du Dich freiwillig
                mit Google anmeldest, verarbeitet Firebase Authentication zur Anmeldung unter anderem Deine
                bestätigte Google-E-Mail-Adresse und eine eindeutige Firebase-Konto-ID. Bei manueller
                Übertragung speichern wir Deine übertragenen Spielstände und Datum, Version und Spielzeiten
                mit der Konto-ID in einer getrennten Firestore-Datenbank in Frankfurt am Main.
                Die Konto-ID wird nicht mit der Kennung für die Reichweitenmessung verknüpft.</p>
              <p>Im <a href="https://games.paulikreisch.de/konto">Games-Konto</a> kannst Du Deine Kontodaten
                herunterladen oder das Konto mit den Cloud-Spielständen löschen. Lokale Spielstände und
                Dein Google-Konto bleiben erhalten.</p>
              <p>Weitere Informationen: <a href="https://firebase.google.com/support/privacy">Datenschutz
                bei Firebase</a> und <a href="https://policies.google.com/privacy?hl=de">Datenschutzerklärung
                von Google</a>.</p>
            </>}

            <h2>3. Cookies und Einwilligung</h2>
            <p>
              Wir setzen Cookies und vergleichbare Technologien nur nach Deiner Einwilligung ein
              (Art. 6 Abs. 1 lit. a DSGVO i. V. m. § 25 TDDDG). Notwendige Cookies, die für den Betrieb der
              Seite erforderlich sind, werden ohne Einwilligung gesetzt. Deine Auswahl kannst Du jederzeit über
              den Consent-Dialog anpassen. Details entnimmst Du der <Link href="/cookie-richtlinie">Cookie-Richtlinie</Link>.
            </p>

            <h2>4. Betroffenenrechte</h2>
            <p>
              Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16 DSGVO), Löschung
              (Art. 17 DSGVO), Einschränkung der Verarbeitung (Art. 18 DSGVO), Datenübertragbarkeit
              (Art. 20 DSGVO) sowie Widerspruch gegen die Verarbeitung (Art. 21 DSGVO). Zudem steht Dir ein
              Beschwerderecht bei einer Aufsichtsbehörde (Art. 77 DSGVO) zu.
            </p>

            <h2>5. KI-generierte Inhalte</h2>
            <p>
              Einzelne Inhalte dieser Seite können mithilfe Künstlicher Intelligenz erzeugt oder bearbeitet
              worden sein. Eine Kennzeichnung erfolgt gemäß Art. 50 der Verordnung (EU) 2024/1689 (EU AI Act)
              in den <Link href="/transparenz">Transparenzhinweisen</Link>.
            </p>
    </LegalPage>
  );
}
