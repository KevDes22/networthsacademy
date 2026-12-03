import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout } from "@/components/academy-public";
import { pageHead } from "@/lib/academy";
import { verifyAcademyCertificate } from "@/lib/academy-certification.functions";
import { formatCertificateDate } from "@/lib/academy-certification";

export const Route = createFileRoute("/verify-certificate/$certificateId")({
  head: () => ({
    meta: [
      ...pageHead("Verify a certificate", "Check a certificate issued by Networths Academy.").meta,
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  loader: ({ params }) => verifyAcademyCertificate({ data: params.certificateId }),
  component: VerificationPage,
  errorComponent: () => (
    <PublicLayout>
      <main className="container-wide section">
        <h1 className="section-title">Verification temporarily unavailable</h1>
        <p className="mt-4">Please try scanning the certificate again later.</p>
      </main>
    </PublicLayout>
  ),
});

function VerificationPage() {
  const certificate = Route.useLoaderData();
  return (
    <PublicLayout>
      <main className="container-wide section">
        <h1 className="section-title">
          {certificate ? "Certificate verified" : "Certificate not found"}
        </h1>
        {certificate ? (
          <>
            <p className="mt-4">
              Compare these official details with the certificate you received.
            </p>
            <dl className="mt-6 grid max-w-xl gap-4 rounded-lg border bg-card p-6">
              <div>
                <dt className="font-semibold">Awarded to</dt>
                <dd>{certificate.learnerName}</dd>
              </div>
              <div>
                <dt className="font-semibold">Course</dt>
                <dd>{certificate.courseTitle}</dd>
              </div>
              <div>
                <dt className="font-semibold">Issue date</dt>
                <dd>{formatCertificateDate(certificate.issuedAt)}</dd>
              </div>
              <div>
                <dt className="font-semibold">Certificate ID</dt>
                <dd className="break-all">{certificate.id}</dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="mt-4">
            Networths Academy could not find an issued certificate for this ID.
          </p>
        )}
      </main>
    </PublicLayout>
  );
}
