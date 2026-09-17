-- In-app notifications (e.g. affiliation request rejected)
CREATE TABLE `notifications` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`),
  `type` text NOT NULL,
  `title` text NOT NULL,
  `body` text,
  `meta_json` text,
  `read_at` text,
  `created_at` text NOT NULL
);
