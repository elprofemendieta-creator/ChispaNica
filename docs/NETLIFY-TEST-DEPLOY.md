# Netlify test deployment

The marketplace foundation is developed and validated on the `marketplace-foundation` branch.

## Safety boundaries

- Production remains on `main`.
- Do not merge this branch into `main` until the marketplace acceptance tests pass.
- The `marketplace-foundation` branch uses the Nica Supabase development project.
- Nica environment variables must remain assigned to the branch-deploy context; do not assign them to production.

## Branch preview

When branch deploys are enabled for this branch, Netlify publishes the preview at:

`https://marketplace-foundation--chispanica.netlify.app`

Use this preview to test serverless Netlify Functions. A static server such as Mini Web does not execute the `netlify/functions` handlers; local full-stack testing requires Netlify Dev.

## Acceptance checks

1. Confirm the preview reports a successful deploy for `marketplace-foundation`.
2. Sign in with the Nica development owner account.
3. Test seller creation, seller listing, suspension/reactivation, and recovery.
4. Test seller-side product and inventory operations.
5. Confirm public catalog access and seller storefront identity.
6. Confirm no test records or Nica configuration appear on the production site.
