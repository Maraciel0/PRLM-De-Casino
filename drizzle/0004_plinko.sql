CREATE TABLE IF NOT EXISTS "plinko_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"bet" bigint NOT NULL,
	"risk" text NOT NULL,
	"path" jsonb NOT NULL,
	"bin" integer NOT NULL,
	"multiplier_bps" integer NOT NULL,
	"payout" bigint DEFAULT 0 NOT NULL,
	"nonce" integer NOT NULL,
	"client_seed" text NOT NULL,
	"server_seed_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "plinko_rounds" ADD CONSTRAINT "plinko_rounds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plinko_user_idx" ON "plinko_rounds" USING btree ("user_id","created_at");
