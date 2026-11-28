-- Reverses 20261128000000_client_setup_pin_snapshot/migration.sql.

ALTER TABLE "public"."client_setup_pin"
    DROP COLUMN "snapshot";

DELETE FROM "_prisma_migrations" WHERE migration_name = '20261128000000_client_setup_pin_snapshot';
