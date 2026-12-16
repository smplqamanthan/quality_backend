ALTER TABLE public.login_details
ADD COLUMN IF NOT EXISTS page_permissions jsonb;

UPDATE public.login_details
SET page_permissions = '[
  "home",
  "container-stuffing",
  "cotton",
  "cotton-mixing",
  "cotton-planning",
  "cotton-distribution",
  "complaint",
  "dispatch",
  "dispatch-results",
  "yarn-realization",
  "uster-report"
]'::jsonb
WHERE page_permissions IS NULL;

ALTER TABLE public.login_details
ALTER COLUMN page_permissions SET DEFAULT '[]'::jsonb;

ALTER TABLE public.login_details
ALTER COLUMN page_permissions SET NOT NULL;
