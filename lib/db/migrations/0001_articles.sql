-- V1 article records and owner-scoped analysis history.
CREATE TABLE "articles" (
  "id" serial PRIMARY KEY,
  "user_id" text,
  "title" text,
  "url" text,
  "content" text,
  "verdict" text NOT NULL,
  "confidence_score" real NOT NULL,
  "explanation" text NOT NULL,
  "evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "red_flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "positive_indicators" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "share_token" text,
  "analyzed_at" timestamp DEFAULT now() NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
