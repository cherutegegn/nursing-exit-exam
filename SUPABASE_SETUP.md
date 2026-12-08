# Nursing Exit Exam Preparations — Supabase connection

This package is preconfigured with the Supabase **Project URL** and the public **publishable key** supplied by the site owner. The publishable key is intended for browser use. No secret/service-role key is included.

## A. Prepare the Supabase database

1. Open https://supabase.com/dashboard and select `nursing-exit-exam`.
2. Open **SQL Editor** → **New query**.
3. Open `supabase-setup.sql` from this ZIP, copy all of it, paste into the SQL Editor, and press **Run**.
4. The script creates a separate table named `nursing_questions`. It does not alter or delete your existing `questions` table.
5. Your administrator Auth account must already exist and its UUID must already be in `public.admin_users` (you completed this step).

## B. Deploy the website on Netlify (free plan)

1. Extract this ZIP on a computer if possible. The folder inside is `nursing_exit_hub`.
2. In Netlify, open your existing site.
3. Go to **Deploys**.
4. Find the manual deploy area / **Deploy manually**.
5. Upload the contents of the `nursing_exit_hub` folder (including `index.html` and the `assets` folder). Do not upload only the ZIP if Netlify asks for a folder.
6. Wait for the deploy to finish, then open your existing site URL.

No Netlify environment variables are needed for this static-site configuration. The Project URL and publishable key are in the frontend configuration. This is acceptable only because the key is public and database access is enforced by Supabase Row Level Security (RLS).

## C. Test

1. Open the website and select **Admin login**.
2. Sign in with the email and password you created in Supabase Authentication → Users.
3. Add one clearly labelled test question and publish it.
4. Open the public site in a private/incognito browser window and confirm the test question is visible.
5. Do not share the administrator password or any Supabase secret/service-role key.

## Notes

- The four starter questions are demonstrations, not verified official past papers.
- Student progress is stored locally on each student's device. The question bank is shared online.
- The admin page supports adding questions and JSON bulk import. The current edit control edits question text and explanation; deletion is available.
- If the SQL script reports an error, stop and send a screenshot with any secret values hidden. Do not repeatedly run modified SQL without checking the error.
