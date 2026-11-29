CREATE TABLE IF NOT EXISTS "horse_tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"weekday" integer NOT NULL,
	"slope" text NOT NULL,
	"surface" text NOT NULL,
	"distance" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "horse_tracks_weekday_key" ON "horse_tracks" USING btree ("weekday");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "horses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"track_id" uuid NOT NULL,
	"wonder_id" integer NOT NULL,
	"name" text NOT NULL,
	"hilly" integer DEFAULT 0 NOT NULL,
	"flat" integer DEFAULT 0 NOT NULL,
	"concrete" integer DEFAULT 0 NOT NULL,
	"sandy" integer DEFAULT 0 NOT NULL,
	"grassy" integer DEFAULT 0 NOT NULL,
	"snowy" integer DEFAULT 0 NOT NULL,
	"long" integer DEFAULT 0 NOT NULL,
	"short" integer DEFAULT 0 NOT NULL,
	"speed" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horses" ADD CONSTRAINT "horses_track_id_horse_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."horse_tracks"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "horses_track_idx" ON "horses" USING btree ("track_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "horses_wonder_id_key" ON "horses" USING btree ("wonder_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "horse_races" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"race_date" text,
	"track_id" uuid NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"wonder_id" integer,
	"server_seed" text NOT NULL,
	"server_seed_hash" text NOT NULL,
	"nonce" integer DEFAULT 0 NOT NULL,
	"winner_horse_id" uuid,
	"total_pool" bigint DEFAULT 0 NOT NULL,
	"winning_pool" bigint DEFAULT 0 NOT NULL,
	"house_cut" bigint DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horse_races" ADD CONSTRAINT "horse_races_track_id_horse_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."horse_tracks"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horse_races" ADD CONSTRAINT "horse_races_winner_horse_id_horses_id_fk" FOREIGN KEY ("winner_horse_id") REFERENCES "public"."horses"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "horse_races_date_key" ON "horse_races" USING btree ("race_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "horse_races_track_idx" ON "horse_races" USING btree ("track_id","created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "horse_bets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"race_id" uuid NOT NULL,
	"horse_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horse_bets" ADD CONSTRAINT "horse_bets_race_id_horse_races_id_fk" FOREIGN KEY ("race_id") REFERENCES "public"."horse_races"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horse_bets" ADD CONSTRAINT "horse_bets_horse_id_horses_id_fk" FOREIGN KEY ("horse_id") REFERENCES "public"."horses"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horse_bets" ADD CONSTRAINT "horse_bets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "horse_bets_race_idx" ON "horse_bets" USING btree ("race_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "horse_bets_user_idx" ON "horse_bets" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "horse_bets_horse_idx" ON "horse_bets" USING btree ("race_id","horse_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "horse_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"race_id" uuid NOT NULL,
	"horse_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"base_score" integer NOT NULL,
	"wonder1" bigint DEFAULT 0 NOT NULL,
	"wonder2" integer DEFAULT 0 NOT NULL,
	"score" bigint NOT NULL,
	"won" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horse_results" ADD CONSTRAINT "horse_results_race_id_horse_races_id_fk" FOREIGN KEY ("race_id") REFERENCES "public"."horse_races"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "horse_results" ADD CONSTRAINT "horse_results_horse_id_horses_id_fk" FOREIGN KEY ("horse_id") REFERENCES "public"."horses"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "horse_results_race_horse_key" ON "horse_results" USING btree ("race_id","horse_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "horse_results_horse_idx" ON "horse_results" USING btree ("horse_id");
