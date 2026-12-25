// Older production relay versions allow the original viewer origin. This
// frame accepts only discovery and sealed requests from the new viewer.
window.onmessage = async (event) => {
  if (
    event.origin !== "https://expose.aiherd.dev" ||
    event.source !== parent ||
    event.ports.length !== 1
  )
    return;
  const port = event.ports[0];
  const abort = new AbortController();
  let pull;
  let timer;
  const reset = () => {
    clearTimeout(timer);
    timer = setTimeout(() => abort.abort(), 90000);
  };
  abort.signal.onabort = () => pull?.();
  port.onmessage = ({ data }) => {
    if (data === "pull") pull?.();
    else abort.abort();
  };
  reset();
  try {
    const { path, body } = event.data;
    if (
      typeof path !== "string" ||
      !(body == null
        ? /^\/v1\/(version|reg\/[a-f0-9]{32})$/.test(path)
        : /^\/v1\/q\/[a-f0-9]{32}$/.test(path) &&
          body instanceof Uint8Array &&
          body.length <= 4194304)
    )
      throw new Error("Invalid transport request");
    const response = await fetch("https://oci01.aiherd.dev" + path, {
      ...(body && {
        method: "POST",
        body,
        headers: { "content-type": "message/ohttp-req" },
      }),
      redirect: "error",
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: abort.signal,
    });
    const reader = response.body?.getReader();
    port.postMessage(response.status);
    while (reader) {
      abort.signal.throwIfAborted();
      await new Promise((resolve) => {
        pull = resolve;
      });
      abort.signal.throwIfAborted();
      reset();
      const { done, value } = await reader.read();
      if (done) break;
      port.postMessage(value, [value.buffer]);
    }
    port.postMessage("done");
  } catch {
    port.postMessage("error");
  } finally {
    clearTimeout(timer);
    port.close();
    abort.abort();
  }
};
