-- Ensure PostgreSQL CHECK rejects NULL embedding (three-valued logic guard)
ALTER TABLE "knowledge_chunks"
DROP CONSTRAINT "knowledge_chunks_embedding_dimensions_check";

ALTER TABLE "knowledge_chunks"
ADD CONSTRAINT "knowledge_chunks_embedding_dimensions_check"
CHECK (
  "embedding" IS NOT NULL
  AND (
    ("embedding" = ARRAY[]::DOUBLE PRECISION[] AND "embedding_dimensions" IS NULL)
    OR
    ("embedding_dimensions" IS NOT NULL AND "embedding_dimensions" > 0 AND array_length("embedding", 1) = "embedding_dimensions")
  )
);