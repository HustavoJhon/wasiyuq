CREATE TABLE "pet_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pet_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pet_images_content_type_valid" CHECK ("pet_images"."content_type" in ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "pet_images_dimensions_valid" CHECK ("pet_images"."byte_size" > 0 and "pet_images"."width" > 0 and "pet_images"."height" > 0),
	CONSTRAINT "pet_images_position_valid" CHECK ("pet_images"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "pets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"species" text NOT NULL,
	"breed" text,
	"age_years" integer,
	"age_months" integer,
	"gender" text,
	"size" text NOT NULL,
	"color" text,
	"description" text,
	"medical_notes" text,
	"status" text DEFAULT 'available' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "pets_slug_format" CHECK ("pets"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "pets_name_not_blank" CHECK (length(btrim("pets"."name")) > 0),
	CONSTRAINT "pets_species_valid" CHECK ("pets"."species" in ('dog', 'cat', 'rabbit', 'bird', 'other')),
	CONSTRAINT "pets_gender_valid" CHECK ("pets"."gender" in ('male', 'female')),
	CONSTRAINT "pets_size_valid" CHECK ("pets"."size" in ('small', 'medium', 'large')),
	CONSTRAINT "pets_status_valid" CHECK ("pets"."status" in ('available', 'in_process', 'adopted', 'withheld')),
	CONSTRAINT "pets_age_valid" CHECK (("pets"."age_years" is null and "pets"."age_months" is null) or ("pets"."age_years" is not null and "pets"."age_months" is not null and "pets"."age_years" between 0 and 50 and "pets"."age_months" between 0 and 11))
);
--> statement-breakpoint
ALTER TABLE "pet_images" ADD CONSTRAINT "pet_images_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pets" ADD CONSTRAINT "pets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pet_images_storage_key_unique" ON "pet_images" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "pet_images_pet_position_idx" ON "pet_images" USING btree ("pet_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "pets_slug_unique" ON "pets" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "pets_organization_created_idx" ON "pets" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "pets_catalog_idx" ON "pets" USING btree ("status","created_at") WHERE "pets"."deleted_at" is null;