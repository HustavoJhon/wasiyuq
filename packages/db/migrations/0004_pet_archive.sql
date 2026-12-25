CREATE TABLE "pet_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pet_id" uuid NOT NULL,
	"action" text NOT NULL,
	"actor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pet_events_action_valid" CHECK ("pet_events"."action" in ('archived', 'restored', 'deleted'))
);
--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pets" ADD COLUMN "archived_by" uuid;--> statement-breakpoint
ALTER TABLE "pet_events" ADD CONSTRAINT "pet_events_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pet_events" ADD CONSTRAINT "pet_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pet_events_pet_idx" ON "pet_events" USING btree ("pet_id","created_at");--> statement-breakpoint
ALTER TABLE "pets" ADD CONSTRAINT "pets_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pets" ADD CONSTRAINT "pets_archived_status" CHECK ("pets"."archived_at" is null or "pets"."status" in ('withheld', 'adopted'));--> statement-breakpoint
ALTER TABLE "pets" ADD CONSTRAINT "pets_archived_by_valid" CHECK ("pets"."archived_by" is null or "pets"."archived_at" is not null);