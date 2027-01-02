# Deployment

**Nothing has been deployed.** This guide prepares it: the website on Vercel, the API on Render, and
the database and sign-in on Supabase.

## Before real people use it

- [ ] A doctor and a physiotherapist have checked [the questions and exercises](QUESTIONNAIRE_REVIEW.md)
      and [the Needs attention rules](ALERT_RULES_REVIEW.md)
- [ ] Confirmation emails work with your own email service (step 1)
- [ ] The [checks by hand](TESTING.md#check-by-hand) are done
- [ ] Somebody has decided what to tell users about their health data, how long it is kept, and which
      privacy law applies
- [ ] The database is backed up. The free plan has no backups you can restore yourself

Consider a second Supabase project for real users, so that tests and made-up people stay out of it.

## 1. Supabase

1. In a new project, apply the migrations ([Supabase setup](SUPABASE_SETUP.md)). The project used for
   development already has them.
2. Under **Authentication**, turn on **Confirm email** and connect your email service under custom SMTP.
3. The site address and redirect address follow in step 4, once the website has an address.

## 2. Render (API)

The settings are in [`render.yaml`](../render.yaml).

1. Push the project to GitHub.
2. In Render, choose **New > Blueprint** and select the repository.
3. Enter the values it asks for:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | The project's address |
   | `SUPABASE_PUBLISHABLE_KEY` | The publishable key |
   | `CORS_ORIGINS` | The website's address. Enter `http://localhost:3000` for now, and change it in step 4 |

   Do not add the secret key or the database address. The API does not use them.
4. When it has finished, open `https://YOUR-API.onrender.com/health`. It should show `{"status":"ok"}`.

On the free plan, the API
[sleeps after 15 minutes without visitors](https://render.com/docs/free), and the next visit takes
about a minute. For real users, choose a paid plan.

Later versions are not deployed by themselves (`autoDeployTrigger: "off"`), so that migrations can go
first. Press **Manual Deploy** when ready.

## 3. Vercel (website)

1. In Vercel, choose **Add New > Project** and select the repository.
2. Set **Root Directory** to `frontend`. Vercel recognises Next.js by itself.
3. Add the environment variables:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | The project's address |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The publishable key |
   | `NEXT_PUBLIC_API_URL` | The Render address, without `/` at the end |

4. Press **Deploy**.

These values are built into the website.
[A change needs a new deployment](https://vercel.com/docs/environment-variables).

## 4. Connect them

1. **Render:** set `CORS_ORIGINS` to the website's exact address, for example
   `https://YOUR-SITE.vercel.app`, without `/` at the end. Separate several with commas.
2. **Supabase > Authentication > URL Configuration:** set **Site URL** to the website's address, and add
   `https://YOUR-SITE.vercel.app/auth/callback` to the redirect URLs. Use the
   [exact address in production](https://supabase.com/docs/guides/auth/redirect-urls), not `*`.

For your own domain, add it in Vercel, then use it in both places above.

Preview deployments on Vercel have other addresses, so the API refuses them unless you add those to
`CORS_ORIGINS`.

## 5. Check it

1. Register with a real email address and open the confirmation link.
2. Complete a check-in, reload, and see that it is still there.
3. Register a caregiver on another device, use a code, approve it, and open the overview.
4. Press **Stop sharing**, and check that the caregiver can no longer open the page.
5. In Supabase, open **Advisors > Security** and check that there are no errors.

## Releasing a new version

1. Run the [tests](TESTING.md).
2. Apply new migrations. They only add things, so the running version usually keeps working. If a
   release changes the questions, deploy straight afterwards.
3. Deploy the API, then the website.

To go back, choose an earlier deployment in Render and in Vercel. Leave the database as it is.

## Reminders outside the app: not built

Reminders appear inside the app only, and are worked out while somebody has it open. Nothing is sent
by push message, email or SMS.

The groundwork is there. Every reminder is a row in `notifications` with a person, a title, a text, a
due time and a `dedupe_key` that prevents duplicates. Sending them would need:

| Part | For push | For email |
|---|---|---|
| Something that runs every few minutes | A scheduled job that works out reminders for everybody | The same |
| Access for that job | Its own narrow database role or function. The app's own rules only allow one signed-in person at a time | The same |
| A service | Web Push with VAPID keys, or Firebase Cloud Messaging | A provider such as the one used for sign-in emails |
| Something new to store | Each device's subscription, and permission from the person | Permission from the person, and a way to stop |
| On the website | A service worker and a button that asks for permission. An iPhone also needs the site added to the Home Screen | Nothing |
| A record | Which reminder was sent, and when | The same |

Keep health details out of messages that show on a locked phone. "You have a reminder in FrailtyMap" is
enough.
