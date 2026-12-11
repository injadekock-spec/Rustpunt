// Publieke verbindingsgegevens van Supabase.
// Deze sleutel is bedoeld om in de app te staan: ze geeft op zichzelf geen toegang
// tot gegevens. Alles is afgeschermd met login + Row Level Security per gezin.
window.RUSTPUNT_CONFIG = {
  supabaseUrl: "https://cogyljknypknsvqjiooy.supabase.co",
  supabaseKey: "sb_publishable_upsKhHu4UJGdaXBm00IVDQ_g5K8GAJP",
  timezone: "Europe/Brussels",
  // Publieke sleutel voor meldingen (de bijhorende geheime sleutel staat enkel in Supabase)
  vapidPublicKey: "BO9CRoV-nlH7KQQmvSMarze7mN1bQ-EUxpsbzhQhYuWyO0STkXFJNDL9AYalmaEkEYTVg7WygopCYpAnAA7rKGI",
};
