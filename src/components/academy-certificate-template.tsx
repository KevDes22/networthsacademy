import { QRCodeSVG } from "qrcode.react";
import { formatCertificateDate, type AcademyCertificateRecord } from "@/lib/academy-certification";
import "./academy-certificate-template.css";

function textLength(value: string) {
  return value.length > 78 ? "extended" : value.length > 32 ? "long" : undefined;
}

export function CertificateTemplate({ certificate }: { certificate: AcademyCertificateRecord }) {
  const issuedInstructor = certificate.leadInstructorName?.trim();
  const currentInstructor = certificate.currentLeadInstructorName;
  const verificationUrl = new URL(
    `/verify-certificate/${encodeURIComponent(certificate.id)}`,
    "https://networthsacademy.lovable.app",
  ).href;
  return (
    <div className="academy-certificate-frame">
      <article className="academy-certificate" aria-labelledby="academy-certificate-title">
        <div className="academy-certificate-corners" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="academy-certificate-content">
          <p className="academy-certificate-wordmark" aria-label="Networths Academy">
            Networths Academy
          </p>
          <h2 id="academy-certificate-title" className="academy-certificate-title">
            Certificate of Completion
          </h2>
          <p className="academy-certificate-label">Awarded to</p>
          <p
            className="academy-certificate-learner"
            data-long-text={textLength(certificate.learnerName)}
          >
            {certificate.learnerName}
          </p>
          <p className="academy-certificate-label">for completing</p>
          <p
            className="academy-certificate-course"
            data-long-text={textLength(certificate.courseTitle)}
          >
            {certificate.courseTitle}
          </p>
          <div className="academy-certificate-signatories">
            <Signatory name="Barbara Great Eigbiremolen" role="Program Director" />
            <a className="academy-certificate-verification" href={verificationUrl}>
              <QRCodeSVG value={verificationUrl} level="M" marginSize={4} aria-hidden="true" />
              <span>Scan to verify</span>
            </a>
            <Signatory
              name={issuedInstructor || currentInstructor}
              role={
                !issuedInstructor && currentInstructor
                  ? "Current Lead Instructor"
                  : "Lead Instructor"
              }
            />
          </div>
          <div className="academy-certificate-details">
            <p>Issue date: {formatCertificateDate(certificate.issuedAt)}</p>
            <p>Certificate ID: {certificate.id}</p>
          </div>
        </div>
      </article>
    </div>
  );
}

function Signatory({ name, role }: { name: string | null | undefined; role: string }) {
  return (
    <div className="academy-certificate-signatory">
      <p data-long-text={name ? textLength(name) : undefined}>{name || "—"}</p>
      <p>{role}</p>
    </div>
  );
}
