# Rustpunt

Gezinsapp om de mental load uit je hoofd te halen en tijd voor jezelf te bewaken.
Gedeeld tussen ouders, rustig vormgegeven, werkt op gsm en Chromebook.

## Onderdelen
- **Vandaag** – afspraken uit de gezinsagenda (enkel lezen), wat er vandaag moet, zachte herinneringen bij het openen.
- **Hoofd leegmaken** – typen, inspreken of een foto; alles komt in het **Bakje** en wordt later gesorteerd tot taak, boodschap, afspraak of "laat los".
- **Taken** – groot en klein, met wie en wanneer; "Neem ik" voor taken van nog niemand.
- **Boodschappen** – automatisch gegroepeerd per winkelafdeling.
- **Rust** – minimoment van de dag, de app stelt zelf een rustig moment voor (avond zonder afspraken), zonder punten of schuldgevoel.
- **Piekerparking** – strikt privé per persoon; geparkeerde zorgen met een "kijk-ernaar"-dag.
- **Avondafsluiting** – 3 minuten: bakje, wat lukte vandaag, wat maalt er nog, morgen.
- **Herinneringen** – "Vandaag niet vergeten" bij de eerste opening van de dag, plus pushmeldingen ('s ochtends dagoverzicht, 's avonds afsluiting) via `sw.js` en de edge function `meldingen` (elke 5 min aangeroepen door pg_cron).
- **Taken** kunnen ook *samen* zijn en ruim gepland worden: deze/volgende week, deze/volgende maand.

## Privacy
- Deze repository bevat **alleen code**, geen gegevens.
- Gegevens staan in Supabase (regio Frankfurt), afgeschermd met login en Row Level Security per gezin.
- De gezinsagenda wordt via een geheim iCal-adres **alleen gelezen** door de edge function `agenda`; het adres staat als secret in Supabase, niet in deze code. Er wordt niets bewaard of teruggeschreven.
- Afspraken toevoegen gebeurt via een vooraf ingevulde Google Agenda-link: er komt pas iets in de agenda als je zelf op *Opslaan* tikt.

## Technisch
- Statische site (`index.html`, `app.js`, `styles.css`) voor GitHub Pages.
- `supabase/migrations/` – databaseschema en beveiliging.
- `supabase/functions/agenda/` – agenda-tussenstap (enkel lezen).
- `supabase/functions/meldingen/` – pushmeldingen; geheime sleutels staan in de tabel `app_secrets` (enkel leesbaar voor de server), niet in deze code.

## Week: eten en opvang (v3)
- **Week**-tabblad: per dag het avondeten en de opvang, in blokken van 7 dagen vanaf vandaag.
- **Eten**: 3 voorstellen per dag uit de vaste gerechtenlijst (`recipes.js`) en eigen gerechten. Op een drukke avond (zelf aangeduid, of een afspraak tussen 16u30 en 19u in de gezinsagenda) enkel snelle gerechten of dingen die je op voorhand maakt. Ingrediënten kies je zelf voor de boodschappenlijst. "Zet in de gezinsagenda" opent Google Agenda ingevuld; jij tikt op Opslaan.
- **Opvang**: per moment welke kinderen, wat, uren, uitleg en wie je vraagt. Rustpunt zet het WhatsApp-bericht klaar; jij verstuurt het, en de app volgt op tot het bevestigd is.
- **Opvangcheck**: op zondag de komende 2 weken overlopen. Ook in de ochtendmelding.
- Bakje, Taken en Boodschappen staan samen onder **Lijsten**.
