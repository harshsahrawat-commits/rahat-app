-- The way back from 20261122080000_pay_goes_to_finance.sql: drops the one
-- function it added. Nothing else depends on it in the database; the app's
-- "I have not received it" (app/actions/pay-ask.ts) calls it, so revert that
-- code first, or the button says it could not find where to send the
-- question.

drop function if exists public.pay_finance_route(uuid);
