CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stripe_id" text NOT NULL UNIQUE,
	"test" boolean NOT NULL,
	"status" text DEFAULT 'paid' NOT NULL,
	"email" text NOT NULL,
	"address" jsonb NOT NULL,
	"items" jsonb NOT NULL,
	"total_cents" integer NOT NULL,
	"problem" text,
	"sending_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL REFERENCES "orders"("id"),
	"supplier_order_id" text NOT NULL UNIQUE,
	"status" text DEFAULT 'waiting' NOT NULL,
	"carrier" text,
	"tracking" text,
	"request" jsonb
);
