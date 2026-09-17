-- Add type to tenants: 'club' | 'personal'. Default 'club' for existing rows.
ALTER TABLE `tenants` ADD COLUMN `type` text DEFAULT 'club' NOT NULL;
