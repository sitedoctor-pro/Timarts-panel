timarts Admin Dashboard (PWA)
=============================

1. Configure Supabase URL and publishable/anon key in assets/js/supabase-config.js
   (NEVER put a service_role key in browser code).
2. Run migrations/001_timarts.sql once in Supabase SQL Editor (additive, idempotent).
3. Sign in at login.html with the authorized admin account configured in Supabase Auth.
