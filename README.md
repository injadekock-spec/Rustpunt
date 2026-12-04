# Rustpunt

Gezinsapp om de mental load uit je hoofd te halen en tijd voor jezelf te bewaken.
Gedeeld tussen ouders, rustig vormgegeven, werkt op gsm en Chromebook.

## Onderdelen (versie 1)
- **Vandaag** – afspraken uit de gezinsagenda (enkel lezen), wat er vandaag moet, zachte herinneringen bij het openen.
- **Hoofd leegmaken** – typen, inspreken of een foto; alles komt in het **Bakje** en wordt later gesorteerd tot taak, boodschap, afspraak of "laat los".
- **Taken** – groot en klein, met wie en wanneer; "Neem ik" voor taken van nog niemand.
- **Boodschappen** – automatisch gegroepeerd per winkelafdeling.
- **Rust** – één eigen moment per week (flexibel), minimomenten van 2–10 minuten, zonder punten of schuldgevoel.

## Privacy
- Deze repository bevat **alleen code**, geen gegevens.
- Gegevens staan in Supabase (regio Frankfurt), afgeschermd met login en Row Level Security per gezin.
- De gezinsagenda wordt via een geheim iCal-adres **alleen gelezen** door de edge function `agenda`; het adres staat als secret in Supabase, niet in deze code. Er wordt niets bewaard of teruggeschreven.
- Afspraken toevoegen gebeurt via een vooraf ingevulde Google Agenda-link: er komt pas iets in de agenda als je zelf op *Opslaan* tikt.

## Technisch
- Statische site (`index.html`, `app.js`, `styles.css`) voor GitHub Pages.
- `supabase/migrations/` – databaseschema en beveiliging.
- `supabase/functions/agenda/` – agenda-tussenstap (enkel lezen).
