// Talks to the backend. There are no accounts: the browser makes up a number once, and that's who you are.

function buyer() {
  try {
    const known = localStorage.getItem("buyer");
    if (known) return known;
    const made = crypto.randomUUID();
    localStorage.setItem("buyer", made);
    return made;
  } catch {
    return (buyer.forNow ??= crypto.randomUUID()); // storage is switched off, so it's a new buyer on every visit
  }
}

async function call(method, path, body) {
  const response = await fetch(`/api${path}`, {
    method,
    headers: { "X-Buyer": buyer(), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
  }).catch(() => {
    throw new Error("The box office can’t be reached. Check your connection");
  });
  if (response.status === 204) return null;
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(typeof answer.detail === "string" ? answer.detail : "Something went wrong. Try again"), { status: response.status });
  return answer;
}

export const getHouse = () => call("GET", "/house");
export const holdSeat = (seat) => call("POST", "/holds", { seat });
export const letGo = (seat) => call("DELETE", `/holds/${seat}`);
export const bookSeats = (seats) => call("POST", "/bookings", { seats });
export const runRace = (rule) => call("POST", "/race", { rule });
export const raceTotals = () => call("GET", "/race");
