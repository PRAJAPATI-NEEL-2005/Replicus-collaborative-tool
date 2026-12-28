const base = process.env.REACT_APP_BACKEND_URL || "http://localhost:5000";

let onLoggedOut = () => {};
export const setOnLoggedOut = (handler) => { onLoggedOut = handler; };

const send = async (method, path, body, options = {}) => {
  let res;
  try {
    res = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", "auth-token": localStorage.getItem("token") || "" },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...options,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  if (res.ok) return res;

  const data = await res.json().catch(() => ({}));
  if (res.status === 401) onLoggedOut();
  throw Object.assign(new Error(data.error || "Something went wrong. Try again."), { status: res.status });
};

const json = (method) => async (path, body) => (await send(method, path, body)).json();

export const api = {
  get: json("GET"),
  post: json("POST"),
  put: json("PUT"),
  patch: json("PATCH"),
  delete: json("DELETE"),
  // Calls onText with each piece of the answer as it arrives
  stream: async (path, body, onText, signal) => {
    const res = await send("POST", path, body, { signal });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      onText(decoder.decode(value, { stream: true }));
    }
  },
};
