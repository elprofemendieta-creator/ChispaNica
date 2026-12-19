# ChispaNica production deployment boundary

The live ChispaNica storefront must be deployed from the `main` branch only.

The marketplace work-in-progress is maintained separately on `marketplace-foundation`. That branch is a Netlify branch deploy using the Nica Supabase development project.

## Production safety

- Production branch: `main`.
- Test branch: `marketplace-foundation`.
- Never merge marketplace work into `main` until the owner approves the completed acceptance tests.
- Never assign Nica Supabase environment variable values to the production context.
- The privileged Supabase service-role key must remain secret.
