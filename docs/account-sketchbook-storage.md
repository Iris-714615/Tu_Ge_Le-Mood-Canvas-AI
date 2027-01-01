# Account persistence rollout guide

V447 adds the account-backed sketchbook contract. The local IndexedDB sketchbook stays the source of truth until the user explicitly confirms migration.

## Production prerequisites

1. Create or select a private D1 database for account data.
2. Apply `app-migrations/0001_account.sql` and `app-migrations/0002_artworks.sql` to that database.
3. Create a private R2 bucket for original artwork images.
4. Set `STARTER_ACCOUNT_DB_ID` to the D1 UUID.
5. Set `STARTER_ARTWORK_BUCKET_NAME` to the private R2 bucket name.
6. Keep `DEMO_ACCESS_CODE` and `SESSION_SECRET` configured independently.

The Worker only exposes the account-backed sketchbook routes when both D1 and R2 bindings are present. If either binding is missing, the API returns `artwork_storage_unavailable` and the browser keeps the complete local sketchbook.

## Migration behavior

- The browser sends a batch only after the signed-in user presses “保存到账号”.
- Each artwork is keyed by `(user_id, source_id)`, so retrying a batch is idempotent.
- D1 stores metadata, reply text and correction history.
- R2 stores the original `first` and `last` image bytes with private object keys.
- A failed second image upload removes the first object.
- A failed database write removes both uploaded objects.
- The local IndexedDB copy is never deleted by migration.
- `GET /api/account/artworks` returns the account's artwork index.
- `GET /api/account/artworks/:id/image/:side` streams an image only to the owning session.

Real cloud readiness still requires applying the migrations and binding the production resources. Local green tests do not prove that remote D1, R2 permissions, email delivery, real models or device behavior are ready.
