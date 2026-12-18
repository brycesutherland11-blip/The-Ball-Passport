# The Ball Passport

Find it. Scan it. Lose it.

A plain website (no build step) for golf balls with QR codes. Anyone who scans a ball sees its story. Logging a find needs a username and an email, and the email is never shown publicly.

## What's in here

| File | What it is |
| --- | --- |
| `index.html` | Home page: how it works, recent finds, balls in play, coming soon |
| `ball.html` | The page a QR code opens. `/b/BP-0007` sends you here |
| `labels.html` | Printable QR labels for your balls |
| `admin.html` | Your admin page at `/admin`: name balls, add balls and courses, delete finds |
| `assets/config.js` | Your database address and key go here |
| `assets/app.js` | Shared code: reads and writes the database, works out distances |
| `assets/style.css` | Colours, fonts and layout |
| `supabase/schema.sql` | Creates the database tables, privacy rules and the first 20 balls |
| `supabase/002_email_codes_and_admin.sql` | Email confirmation for finds, and admin access |
| `supabase/003_admin_edits_finds.sql` | Lets admins edit a find from the admin page |
| `supabase/004_admin_deletes_courses.sql` | Lets admins delete a course from the admin page |
| `_redirects` | Makes the short `/b/BP-0007` links work on Cloudflare Pages |

Until `config.js` has your Supabase details, the site runs in **demo mode** with sample data saved only in your browser.

## Setting it up (all free)

### 1. Database: Supabase
1. Sign up at https://supabase.com (the "Continue with GitHub" button is quickest).
2. Click **New project**. Name it `the-ball-passport`, set a database password (save it somewhere), and pick the **Canada (Central)** region.
3. When it's ready, open **SQL Editor**, click **New query**, paste everything from `supabase/schema.sql`, and press **Run**.
4. Open **Project Settings → API Keys** (or **Data API**). Copy the **Project URL** and the **publishable** key (it may be called `anon` `public`). Never share the `secret` or `service_role` key.
5. Put both into `assets/config.js`.

Free projects pause after about a week with no visits. If that happens, open the Supabase dashboard and click **Restore**.

### 1b. Email codes (free, with Brevo)
Finders confirm their email with a 6-digit code before a find is saved. Supabase's built-in email only reaches your own team, so it needs a free sender:
1. Sign up at https://www.brevo.com (free plan: 300 emails a day).
2. In Brevo, open **Senders, Domains & Dedicated IPs → Senders → Add a sender** and verify your email address.
3. Open **SMTP & API → SMTP** and click **Generate a new SMTP key**. Note the **SMTP login** shown on that page and the key.
4. In Supabase, open **Authentication → Emails → SMTP Settings**, turn on **Enable custom SMTP** and fill in: sender email = the address you verified, sender name = `The Ball Passport`, host = `smtp-relay.brevo.com`, port = `587`, username = the Brevo SMTP login, password = the SMTP key. Save.
5. In **Authentication → Emails → Templates**, change both **Magic link** and **Confirm signup** so the message shows the code:
   - Subject: `Your Ball Passport code`
   - Body: `<h2>Your Ball Passport code</h2><p>Enter this code to confirm your email:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">{{ .Token }}</p><p>If you didn't ask for this, you can ignore this email.</p>`
6. In **Authentication → URL Configuration**, set **Site URL** to your live site address.
7. In **SQL Editor**, run `supabase/002_email_codes_and_admin.sql`, then add yourself as admin:
   `insert into public.admins (email) values ('you@example.com');` (lowercase).

Then run `supabase/003_admin_edits_finds.sql` and `supabase/004_admin_deletes_courses.sql` so editing finds and deleting courses work on the admin page.

If you ever re-run `schema.sql`, run `002`, `003` and `004` again after it.

Emails sent from a Gmail address can land in spam. Once you own a domain, verify it in Brevo and send from it (for example `hello@yourdomain.com`).

### 2. Hosting: Cloudflare (Workers)
1. In Cloudflare, go to **Workers & Pages → Create → Import a repository** and choose this repo.
2. Leave the build command empty and keep the deploy command as `npx wrangler deploy`. Click **Deploy**.
3. `wrangler.jsonc` tells Cloudflare to serve the files as a static site. `.assetsignore` keeps the database script and README off the live site.

#### Alternative: Cloudflare Pages
1. Sign up at https://dash.cloudflare.com/sign-up.
2. Go to **Workers & Pages → Create → Pages → Connect to Git**, and choose this repository.
3. Framework preset: **None**. Build command: leave it empty. Build output directory: `/`.
4. Click **Save and Deploy**. Your site will be at `https://<project-name>.pages.dev`. Every change pushed to GitHub updates it automatically.

### 3. Domain (optional, costs about $15 a year)
Buy it in Cloudflare under **Domain Registration**, then add it to the Pages project under **Custom domains**. **Decide on the domain before printing balls**, because the address is baked into every QR code.

### 4. QR codes
Open `/labels` on your live site, set the web address (for example `https://theballpassport.com/b/`), choose ball numbers and size, then print or download each code as an SVG. Print a test sheet and scan it before printing on balls.

## Managing balls
Use `/admin` on your site (sign in with your admin email). You can also do it in Supabase: open **Table Editor → balls** to give a ball a name, owner name and message, or set `active` to false to retire it. Add courses in **courses**. Finds appear in **finds**, with emails visible only to you.
