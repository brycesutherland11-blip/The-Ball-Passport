// The Ball Passport settings.
// Paste your Supabase project URL and publishable (or "anon") key here.
// Both are safe to be public: the database rules in supabase/schema.sql decide what anyone can read or write.
// Leave them empty and the site runs in demo mode with sample data saved in your browser.
window.BP_CONFIG = {
  supabaseUrl: "",
  supabaseKey: "",
  // Used on the QR label sheet. Change it once you have your own domain.
  ballUrlBase: location.origin + "/b/",
};
