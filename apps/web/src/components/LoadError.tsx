import { errorMessage } from "../app/errorMessage.ts";
import { Button } from "./Button.tsx";
import { Notice } from "./Notice.tsx";

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Notice tone="error">
      <p>{errorMessage(error)}</p>
      <Button variant="secondary" onClick={onRetry}>
        Tekrar dene
      </Button>
    </Notice>
  );
}
