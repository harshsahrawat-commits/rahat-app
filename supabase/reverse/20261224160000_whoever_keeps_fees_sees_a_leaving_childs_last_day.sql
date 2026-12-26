-- Reverse of 20261224160000_whoever_keeps_fees_sees_a_leaving_childs_last_day.sql:
-- fee_leavers() goes, and whoever keeps fees no longer sees which children are
-- leaving or their last day. Nothing was stored by it, so nothing is lost.

set lock_timeout = '10s';

drop function public.fee_leavers(uuid);
