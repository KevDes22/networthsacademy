# Branded certificate

Apply [the certificate signatories SQL](certificate-signatories-lovable.sql) after the existing certification database setup. This adds a private field to the issued certificate and captures the assigned instructor's registered profile name when the certificate is created. Later edits to a profile or course assignment do not alter an issued certificate. The authorized certificate list returns the stored name to its owner. The Program Director printed on the template is Barbara Great Eigbiremolen.

When an issued certificate has no stored instructor, the certificate view displays the course’s current assigned profile name under **Current Lead Instructor** when available. This display does not backfill the historical issuance record. The instructor line stays blank for courses without an assigned instructor with a registered name.

In a test course with an assigned instructor, issue a certificate, then open it from **Certificates** and use **Print or save PDF**. Confirm that the certificate is landscape, the PDF contains one page, and the issue date, ID and names match the issued record. Change the instructor profile name afterwards and confirm the old certificate displays the original name.

The printed QR opens the Academy verification page for the certificate UUID. Check it from a signed-out browser against a real issued record, and check that an unknown UUID shows “Certificate not found”. The verification lookup requires the Academy server’s existing Supabase service role to have SELECT access to the certificate table.
