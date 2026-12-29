import type { ReactNode } from "react";
import { Bone, Loading } from "../../components/Loading.tsx";
import { AuthPanel } from "./AuthPanel.tsx";
import { useSession } from "./useSession.ts";

type Props = { title: string; fields: number; children: ReactNode };

/** A form for guests. Someone who is signed in goes on without seeing it. */
export function GuestPanel({ title, fields, children }: Props) {
  const isLoading = useSession().data === undefined;

  return (
    <AuthPanel title={title}>
      {isLoading ? (
        <Loading>
          {Array.from({ length: fields }, (_, i) => (
            <Bone key={i} height="3.75rem" />
          ))}
          <Bone height="3.25rem" />
        </Loading>
      ) : (
        children
      )}
    </AuthPanel>
  );
}
