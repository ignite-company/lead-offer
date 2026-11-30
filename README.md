# Ignite Lead Offer

The main page and both headline routes use the same four-question bathroom-remodel intake. The
contact form saves the full application before it opens the booking calendar.

## Before deploying

- Apply the migration in `supabase/migrations` to the Supabase project
  designated for this funnel. It creates a separate table and does not alter the
  original Ignite funnel.
- Configure `LEAD_OFFER_SUPABASE_URL` and `LEAD_OFFER_SUPABASE_SECRET_KEY`
  as server-only environment variables. Optionally configure
  `LEAD_OFFER_GHL_WEBHOOK_URL` and map the four answers in the receiving workflow.
- The copied browser tracking, HighLevel booking links and post-booking redirect
  still point to the original funnel's destinations. Confirm or isolate those
  destinations before sharing a hosted preview or using it for campaign traffic.
