-- Lets a tech "pick up" an open priority alert so everyone watching Live
-- Room (Leithan included -- she's on every role's nav for it) can see at a
-- glance who's already handling it, instead of the alert just sitting
-- there with no indication anyone's on it.
ALTER TABLE public.priority_alerts ADD COLUMN IF NOT EXISTS picked_up_by UUID REFERENCES public.users(user_id);
ALTER TABLE public.priority_alerts ADD COLUMN IF NOT EXISTS picked_up_at TIMESTAMPTZ;
