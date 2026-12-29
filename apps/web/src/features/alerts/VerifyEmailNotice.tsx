import { Notice } from "../../components/Notice.tsx";
import { ResendVerification } from "../auth/ResendVerification.tsx";

export function VerifyEmailNotice({ email }: { email: string }) {
  return (
    <Notice tone="warning">
      <p>
        <strong>E-postanı doğrula.</strong> Alarm kurabilmen için {email} adresini doğrulaman gerekiyor.
      </p>
      <ResendVerification email={email} />
    </Notice>
  );
}
