# Setting up accounts

Sign-in stays hidden on the site until step 5. Menus on these sites move around from time to time, so names may differ slightly.

Never put the **database password**, the **Google client secret** or Supabase's **secret key** in this repo.

## 1. Create the Supabase project

1. Sign up at [supabase.com](https://supabase.com) and create a new project called `just-games`.
2. Choose a region near your players, and save the database password in a password manager.
3. Find two things and keep them handy. Both are safe to share:
   - the **project URL**, such as `https://abcdefgh.supabase.co`. The `abcdefgh` part is the project's **ref**.
   - the **publishable key**, under **Project Settings → API Keys**. It starts with `sb_publishable_`.

## 2. Create the database

Run these from the project folder, putting in your own ref. The first opens a browser to sign in, and the others may ask for the database password.

```sh
npx supabase@3.8.0 login
npx supabase@3.8.0 link --project-ref YOUR-REF
npx supabase@3.8.0 db push
```

`db push` lists the files in `supabase/migrations` and asks before running them.

## 3. Set up Google

In [Google Cloud](https://console.cloud.google.com), create a project called `Just Games`, then open [Google Auth Platform](https://console.cloud.google.com/auth/overview).

1. **Branding:** enter the app name and your support email. Google shows that email to people signing in.
   - Home page: `https://forrest-s.github.io/just-games/`
   - Privacy policy: `https://forrest-s.github.io/just-games/privacy.html`
   - Leave the logo empty, since adding one starts a longer review.
2. **Audience:** choose **External**.
3. **Data Access:** add `openid`, `userinfo.email` and `userinfo.profile`, and nothing else.
4. **Clients:** create a client of type **Web application**.
   - Authorized JavaScript origins: `https://forrest-s.github.io` and `http://localhost:8000`
   - Authorized redirect URIs: `https://YOUR-REF.supabase.co/auth/v1/callback`
5. Copy the client ID and client secret for the next step.
6. Back in **Audience**, choose **Publish app**. Until then, only the test users you list there can sign in.

## 4. Connect Google to Supabase

In the Supabase dashboard, under **Authentication**:

1. **Sign In / Providers → Google:** turn it on and paste in the client ID and client secret.
2. **Sign In / Providers → Email:** turn it off. The site only offers Google, and leaving it on would let people make accounts another way.
3. **URL Configuration:**
   - Site URL: `https://forrest-s.github.io/just-games/account.html`
   - Redirect URLs: `https://forrest-s.github.io/just-games/account.html` and `http://localhost:8000/account.html`

## 5. Turn on sign-in

Put the project URL and publishable key at the top of [`shared/backend.js`](../shared/backend.js). Before pushing, try it at <http://localhost:8000/account.html>:

```sh
python -m http.server 8000
```

Check that you can sign in, sign out, sign in again and delete the account.
