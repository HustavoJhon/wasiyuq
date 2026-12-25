CREATE TABLE "pet_slugs" (
	"slug" text PRIMARY KEY NOT NULL,
	"pet_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pet_slugs_format" CHECK ("pet_slugs"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
--> statement-breakpoint
ALTER TABLE "pet_slugs" ADD CONSTRAINT "pet_slugs_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pet_slugs_pet_idx" ON "pet_slugs" USING btree ("pet_id");--> statement-breakpoint
-- Links shared so far keep working: every current slug (deleted pets included) starts the history.
INSERT INTO "pet_slugs" ("slug", "pet_id", "created_at") SELECT "slug", "id", "created_at" FROM "pets";
