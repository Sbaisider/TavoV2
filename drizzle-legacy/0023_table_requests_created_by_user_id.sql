-- Step 11.5: PR-scoped table requests — who created/owns the request.
ALTER TABLE "table_requests" ADD COLUMN "created_by_user_id" TEXT REFERENCES "users"("id");
