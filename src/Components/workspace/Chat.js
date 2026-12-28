import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import toast from "react-hot-toast";
import { AuthContext } from "../../context/AuthContext";
import { clock } from "../../lib/time";
import { Avatar, IconButton, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";

const day = (at) => new Date(at).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

const Chat = () => {
  const client = useClient();
  const { user } = useContext(AuthContext);
  const messages = useRoom((s) => s.messages);
  const more = useRoom((s) => s.moreMessages);
  const online = useRoom((s) => s.status === "online");
  const [text, setText] = useState("");
  const [run, busy] = useAction();
  const list = useRef(null);
  const atEnd = useRef(true);
  const height = useRef(0);

  // Stay at the newest message, or at the same place when older ones are added above
  const newest = messages[messages.length - 1]?.id;
  const oldest = messages[0]?.id;
  useEffect(() => { if (atEnd.current) list.current.scrollTop = list.current.scrollHeight; }, [newest]);
  useLayoutEffect(() => {
    if (!atEnd.current && height.current) list.current.scrollTop += list.current.scrollHeight - height.current;
    height.current = list.current.scrollHeight;
  }, [oldest]);

  const send = async (e) => {
    e.preventDefault();
    const message = text.trim();
    if (!message) return;
    setText("");
    atEnd.current = true;
    try {
      await client.sendMessage(message);
    } catch (error) {
      setText((now) => now || message);
      toast.error(error.message);
    }
  };

  return (
    <>
      <div className="panel-body" ref={list} onScroll={(e) => {
        const box = e.currentTarget;
        atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
        height.current = box.scrollHeight;
      }}>
        {more && <button className="link-btn d-block mx-auto mb-3" disabled={busy} onClick={() => { atEnd.current = false; run(() => client.loadOlderMessages()); }}>Show older messages</button>}
        {!messages.length && <p className="muted">No messages yet. Messages are saved with the room.</p>}
        {messages.map((m, i) => {
          const before = messages[i - 1];
          const newDay = !before || day(before.at) !== day(m.at);
          const grouped = !newDay && before.userId === m.userId && new Date(m.at) - new Date(before.at) < 5 * 60000;
          return (
            <div key={m.id}>
              {newDay && <div className="day">{day(m.at)}</div>}
              <div className={`message ${m.userId === user.id ? "mine" : ""} ${grouped ? "grouped" : ""}`}>
                {!grouped && <div className="message-head"><Avatar id={m.userId} name={m.name} size={22} /><strong>{m.name}</strong><time className="muted">{clock(m.at)}</time></div>}
                <p>{m.text}</p>
              </div>
            </div>
          );
        })}
      </div>
      <form className="composer" onSubmit={send}>
        <textarea rows={2} maxLength={2000} value={text} placeholder={online ? "Write a message" : "You're offline"} aria-label="Message" disabled={!online}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }} />
        <IconButton type="submit" icon={Send} label="Send" disabled={!text.trim() || !online} />
      </form>
    </>
  );
};

export default Chat;
