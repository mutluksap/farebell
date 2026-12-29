import { useEffect } from "react";
import { useSession } from "../auth/useSession.ts";
import { useAddPushDeviceMutation } from "./profileApi.ts";
import { getSubscription, toDevice } from "./push.ts";

/**
 * Tells the server again who uses this device: someone else may have signed in, and a new
 * password makes the server forget all devices. Does nothing where notifications are off.
 */
export function usePushSync(): void {
  const sessionId = useSession().data?.session.id;
  const [addDevice] = useAddPushDeviceMutation();

  useEffect(() => {
    if (!sessionId) return;
    getSubscription().then(
      (subscription) => subscription && addDevice(toDevice(subscription, false)),
      () => {}, // tried again when the app is opened the next time
    );
  }, [sessionId, addDevice]);
}
