ALTER TABLE "restaurants" ALTER COLUMN "features" SET DEFAULT '{"whatsapp":true,"qr":true,"delivery":true,"pickup":true,"dineIn":true,"onlineStore":true}'::jsonb;--> statement-breakpoint
UPDATE "restaurants"
SET "features" = jsonb_set(COALESCE("features", '{}'::jsonb), '{pickup}', 'true'::jsonb, true)
WHERE NOT (COALESCE("features", '{}'::jsonb) ? 'pickup');
