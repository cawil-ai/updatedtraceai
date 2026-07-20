import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
} from "../../config/supabase.config";

//* This service provides helper functions to handle Supabase auth requests.
//* Only the login request is here for now, but other auth requests
//* should also be handled using helper functions on this file.
//* Returns the session: { access_token, user: { id, email, ... }, ... }
export const loginRequest = async (email, password) => {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error_description || json.msg || "Login failed");
  }
  return json;
};
