# Image storage and session operations

## Image storage

The public image URL is served by the PHP `/api/media/{path}` route, while the
image bytes are read from `UPLOAD_DIR`. A database row containing an image URL
does not prove that the corresponding file still exists.

Set `UPLOAD_DIR` to an absolute, persistent directory outside `public_html` and
outside versioned/replaced release directories. Replace `CPANEL_USER` in the
example `.env` value with the hosting account's real path. Every web process
and worker that reads or writes media must use the same mounted directory.
Keep existing files when deploying; do not clear or recreate the upload
directory as part of a release.

For an existing image that returns 404, verify that the exact file exists under
`UPLOAD_DIR` and that the PHP process can read it. Restore missing files from
the production backup or previous persistent volume, preserving their relative
`images/YYYY/MM/<filename>` paths. Do not rewrite product image URLs to unrelated
placeholders or import seed data over production records.

## Session policy and keepalive

`SESSION_TTL` is the server-enforced sliding idle timeout, and
`SESSION_ABSOLUTE_TTL` is the hard maximum lifetime. Valid API requests extend
the idle expiry but never beyond the absolute expiry. The browser sends the
HttpOnly session cookie with credentialed API calls; production responses do
not expose the raw session token to JavaScript.

The frontend refreshes the session using `/auth/me` every five minutes only
while the page is visible and has recent user activity. Network errors do not
clear the local authenticated state; an actual 401 from a protected API request
does. Configure timeouts according to the security requirements and ensure
`SESSION_ABSOLUTE_TTL` remains finite.
