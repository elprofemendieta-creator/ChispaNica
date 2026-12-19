# Netlify test deployment

The marketplace foundation is developed and validated on the `marketplace-foundation` branch.

## Safety boundaries

- Production remains on `main`.
- Do not merge this branch into `main` until the marketplace acceptance tests pass.
- The `marketplace-foundation` branch uses the Nica Supabase development project.
- Nica environment variables must remain assigned to the branch-deploy context; do not assign them to production.
- `SUPABASE_ANON_KEY` is the public publishable client key and must not be marked as a secret because it is intentionally present in `config.js`.
- `SUPABASE_SERVICE_ROLE_KEY` is privileged and must remain secret.
- Confirm the latest deployment context is `branch-deploy` before testing server-side seller administration.

## Branch preview

When branch deploys are enabled for this branch, Netlify publishes the preview at:

`https://marketplace-foundation--chispanica.netlify.app`

Use this preview to test serverless Netlify Functions. A static server such as Mini Web does not execute the `netlify/functions` handlers; local full-stack testing requires Netlify Dev.

## Acceptance checks

1. Confirm the preview reports a successful deploy for `marketplace-foundation` with context `branch-deploy`.
2. Confirm the functions receive `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
3. Sign in with the Nica development owner account.
4. Test seller creation, seller listing, suspension/reactivation, and recovery.
5. Test seller-side product and inventory operations.
6. Confirm public catalog access and seller storefront identity.
7. Confirm no test records or Nica configuration appear on the production site.
