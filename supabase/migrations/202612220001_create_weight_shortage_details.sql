CREATE TABLE IF NOT EXISTS public.weight_shortage_details (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  "PO CODE" text NULL,
  "PO DATE" date NULL,
  "MRN CODE" text NULL,
  "MRN DATE" date NULL,
  "INVOICE NO" text NULL,
  "INVOICE DATE" date NULL,
  "SUPPLIER" text NULL,
  "VARIETY" text NULL,
  "ITEM TYPE" text NULL,
  "ITEM NAME" text NULL,
  "INVOICE QTY" numeric NULL,
  "quantity (kg)" numeric NULL,
  "No of bales" numeric NULL,
  created_at timestamp with time zone NULL DEFAULT now(),
  CONSTRAINT weight_shortage_details_pkey PRIMARY KEY (id)
);
