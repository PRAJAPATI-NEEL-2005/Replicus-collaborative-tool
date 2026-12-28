import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import toast from "react-hot-toast";
import { RoomClient } from "../../lib/roomClient";

export const RoomContext = createContext(null);

export const useRoomClient = (roomId, token, user) => {
  const [client, setClient] = useState(null);
  useEffect(() => {
    const notify = (text, kind) => (kind === "error" ? toast.error(text) : toast(text, { duration: 2500 }));
    const created = new RoomClient({ roomId, token, user, notify });
    setClient(created);
    return () => created.destroy();
  }, [roomId, token, user]);
  return client;
};

export const useClient = () => useContext(RoomContext);

// Redraws the component only when the part it uses changes
export const useRoom = (select) => {
  const client = useClient();
  return useSyncExternalStore(client.subscribe, () => select(client.getState()));
};
