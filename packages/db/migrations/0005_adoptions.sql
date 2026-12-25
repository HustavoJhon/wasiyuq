CREATE TABLE "adoption_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adoption_id" uuid NOT NULL,
	"action" text NOT NULL,
	"actor_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adoption_events_action_valid" CHECK ("adoption_events"."action" in ('submitted', 'approved', 'rejected', 'cancelled', 'withdrawn', 'completed', 'closed'))
);
--> statement-breakpoint
CREATE TABLE "adoptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pet_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"applicant_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"closure" text,
	"motivation" text NOT NULL,
	"why_this_pet" text,
	"experience_with_pets" boolean NOT NULL,
	"housing_type" text NOT NULL,
	"housing_ownership" text,
	"has_yard" boolean NOT NULL,
	"family_composition" text NOT NULL,
	"has_children" boolean,
	"other_pets" text,
	"hours_alone" integer,
	"veterinary_plan" text,
	"agreement_accepted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adoptions_status_valid" CHECK ("adoptions"."status" in ('pending', 'approved', 'completed', 'rejected', 'cancelled')),
	CONSTRAINT "adoptions_closure_valid" CHECK (case "adoptions"."status" when 'rejected' then "adoptions"."closure" is not null and "adoptions"."closure" in ('team', 'pet_adopted') when 'cancelled' then "adoptions"."closure" is not null and "adoptions"."closure" in ('team', 'applicant') else "adoptions"."closure" is null end),
	CONSTRAINT "adoptions_housing_type_valid" CHECK ("adoptions"."housing_type" in ('house', 'apartment', 'condo', 'other')),
	CONSTRAINT "adoptions_housing_ownership_valid" CHECK ("adoptions"."housing_ownership" in ('own', 'rent', 'other')),
	CONSTRAINT "adoptions_hours_alone_valid" CHECK ("adoptions"."hours_alone" between 0 and 24)
);
--> statement-breakpoint
ALTER TABLE "adoption_events" ADD CONSTRAINT "adoption_events_adoption_id_adoptions_id_fk" FOREIGN KEY ("adoption_id") REFERENCES "public"."adoptions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adoption_events" ADD CONSTRAINT "adoption_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adoptions" ADD CONSTRAINT "adoptions_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adoptions" ADD CONSTRAINT "adoptions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adoptions" ADD CONSTRAINT "adoptions_applicant_id_users_id_fk" FOREIGN KEY ("applicant_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "adoption_events_adoption_idx" ON "adoption_events" USING btree ("adoption_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "adoptions_open_unique" ON "adoptions" USING btree ("pet_id","applicant_id") WHERE "adoptions"."status" in ('pending', 'approved');--> statement-breakpoint
CREATE UNIQUE INDEX "adoptions_chosen_unique" ON "adoptions" USING btree ("pet_id") WHERE "adoptions"."status" in ('approved', 'completed');--> statement-breakpoint
CREATE INDEX "adoptions_pet_idx" ON "adoptions" USING btree ("pet_id");--> statement-breakpoint
CREATE INDEX "adoptions_organization_created_idx" ON "adoptions" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "adoptions_applicant_created_idx" ON "adoptions" USING btree ("applicant_id","created_at");