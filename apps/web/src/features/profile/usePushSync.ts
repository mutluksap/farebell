import { useEffect } from "react";
import { useSession } from "../auth/useSession.ts";
import { useAddPushDeviceMutation } from "./profileApi.ts";
import { getOwnSubscription, toDevice } from "./push.ts";

/**
 * Tells the server again who uses this device: signing out or a new password makes it forget the
 * device, and a session can end without signing out. Does nothing where notifications are off.
 */
export function usePushSync(): void {
  const { session, user } = useSession().data ?? {};
  const sessionId = session?.id;
  const userId = user?.id;
  const [addDevice] = useAddPushDeviceMutation();

  useEffect(() => {
    if (!sessionId || !userId) return;
    getOwnSubscription(userId).then(
      (subscription) => subscription && addDevice(toDevice(subscription, false)),
      () => {}, // tried again when the app is opened the next time
    );
  }, [sessionId, userId, addDevice]);
}
