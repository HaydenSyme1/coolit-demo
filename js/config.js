// Live service settings. Leave the Supabase values blank to run the prototype on this device only.
// From Supabase → Project Settings → API. Both are designed to be public: the database's
// security rules protect the data. Never put the secret / service_role key here.
export const CONFIG = {
  supabaseUrl: 'https://ridmevufrcfdvjtxypbk.supabase.co',
  supabaseAnonKey: 'sb_publishable_dIRy8iAeH4RdpA3-FTXYEw_JsRidXNn', // the publishable key
  // Push notifications: the public half of the push key (safe to share). The private half is a Supabase secret.
  vapidPublicKey: 'BEQXnosiIHG43ur3NAZkTjCzB26eiIef8UdaVfp8sWDRekZWpeJ5n4Lkgil2ocXPNG66AJialjs-8fTcfX6_lOw',
};
