import React, { useState, createContext } from "react";

import { loginRequest } from "./FirebaseAuthentication.service";

//* Context for the Supabase login feature
//* Use data from QR code to help with the Supabase login flow
//* firebaseUser holds the Supabase session: { access_token, user: { id, ... } }
export const FirebaseAuthenticationContext = createContext();

export const FirebaseAuthenticationContextProvider = ({ children }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [error, setError] = useState(null);

  async function onLogin(email, password) {
    setIsLoading(true);
    try {
      const session = await loginRequest(email, password);
      setFirebaseUser(session);
      setIsLoading(false);
    } catch (err) {
      setError(err.toString());
      setIsLoading(false);
    }
  }

  function onLogout() {
    setFirebaseUser(null);
  }

  return (
    <FirebaseAuthenticationContext.Provider
      value={{
        firebaseUser,
        isAuthenticated: !!firebaseUser,
        isLoading,
        error,
        onLogin,
        onLogout,
      }}>
      {children}
    </FirebaseAuthenticationContext.Provider>
  );
};
